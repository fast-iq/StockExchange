import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAlertCycle, runTargetAlerts } from "../src/alerts.js";
import { runWatchdog } from "../src/analytics/watchdog.js";
import { openDb } from "../src/store/db.js";
import { insertBcSnapshot, getSetting, setCollectorStatus, setSetting, upsertCandles, upsertSeason } from "../src/store/repo.js";
import { buildRecommendation } from "../src/analytics/recommendation.js";
import type { BcRate } from "../src/collectors/bestchange.js";

const DAY = 86_400_000;
const POLL = { okx1mMs: 60_000, okx1h1dMs: 600_000, bestchangeMs: 600_000, seasonMs: 21_600_000 };

let db: DatabaseSync;

function seed() {
  db = openDb(":memory:");
  const now = Date.now();
  upsertCandles(
    db,
    "ZEC-USDT",
    "1D",
    Array.from({ length: 40 }, (_, i) => ({ ts: now - (39 - i) * DAY, open: 600 + i * 3, high: 615 + i * 3, low: 595 + i * 3, close: 605 + i * 3, volume: 1000 })),
  );
  upsertCandles(
    db,
    "ZEC-USDT",
    "1H",
    Array.from({ length: 48 }, (_, i) => ({ ts: now - (47 - i) * 3_600_000, open: 720, high: 730, low: 715, close: 720 + i * 0.2, volume: 50 })),
  );
  const bc = (changer: string, slug: string, rate: number): BcRate => ({
    changer, slug, url: `/click.php?id=${rate}`, rate, fromMin: 0.1, fromMax: 100, reserve: 1e6, reviews: 0, hasClaim: false,
  });
  insertBcSnapshot(db, "zec-card", now, [bc("GW", "gw", 73000)]);
  insertBcSnapshot(db, "usdt-trc20-card", now, [bc("UC", "uc", 95)]);
  insertBcSnapshot(db, "usdt-trc20-sbp", now, [bc("US", "us", 94)]);
  upsertSeason(db, Array.from({ length: 15 }, (_, i) => ({ day: new Date(now - (14 - i) * DAY).toISOString().slice(0, 10), score: 70 + i })));
  setSetting(db, "tg_bot_token", "BOT:TOKEN");
  setSetting(db, "tg_chat_id", "7");
}

beforeEach(seed);
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

const okTg = (sent: { texts: string[] } | null = null) =>
  vi.stubGlobal("fetch", async (_url: string | URL, init?: RequestInit) => {
    if (sent) sent.texts.push(String(init?.body ?? ""));
    return { json: async () => ({ ok: true }) } as Response;
  });

describe("runAlertCycle", () => {
  it("sends on first verdict, then stays silent", async () => {
    okTg();
    expect(await runAlertCycle(db, () => {})).toBe(true);
    const state = JSON.parse(getSetting(db, "alert_last")!) as { verdict: string };
    expect(["sell_now", "sell_plan", "hold", "not_sell"]).toContain(state.verdict);
    expect(await runAlertCycle(db, () => {})).toBe(false); // same verdict
  });

  it("alerts again when the verdict changed (outside cooldown)", async () => {
    okTg();
    await runAlertCycle(db, () => {});
    const current = buildRecommendation(db).decision.verdict;
    const other = current === "hold" ? "sell_now" : "hold";
    setSetting(db, "alert_last", JSON.stringify({ verdict: other, ts: Date.now() - 31 * 60_000 }));
    expect(await runAlertCycle(db, () => {})).toBe(true);
  });

  it("respects the 30-min cooldown on verdict change", async () => {
    const current = buildRecommendation(db).decision.verdict;
    const other = current === "hold" ? "sell_now" : "hold";
    setSetting(db, "alert_last", JSON.stringify({ verdict: other, ts: Date.now() - 10 * 60_000 }));
    okTg();
    expect(await runAlertCycle(db, () => {})).toBe(false); // verdict differs, but inside cooldown
  });

  it("does not persist state when telegram fails", async () => {
    vi.stubGlobal("fetch", async () => ({ json: async () => ({ ok: false, description: "boom" }) }) as Response);
    expect(await runAlertCycle(db, () => {})).toBe(false);
    expect(getSetting(db, "alert_last")).toBeNull();
  });

  it("no-op when disabled or unconfigured", async () => {
    setSetting(db, "alerts_enabled", "0");
    okTg();
    expect(await runAlertCycle(db, () => {})).toBe(false);
    setSetting(db, "alerts_enabled", "1");
    setSetting(db, "tg_chat_id", "");
    expect(await runAlertCycle(db, () => {})).toBe(false);
  });

  it("message text carries the headline and route", async () => {
    const sent = { texts: [] as string[] };
    okTg(sent);
    await runAlertCycle(db, () => {});
    expect(sent.texts[0]).toContain("StockExchange");
    expect(sent.texts[0]).toContain("ZEC → RUB");
  });
});

describe("runWatchdog (IO)", () => {
  it("alerts on stale, persists state, recovers", async () => {
    const now = Date.now();
    for (const n of ["okx-1m", "okx-1h1d", "bestchange", "season"]) setCollectorStatus(db, n, true);
    db.prepare("UPDATE collector_status SET last_ok_ts = ? WHERE name = 'okx-1m'").run(now - 40 * 60_000);
    const sent = { texts: [] as string[] };
    okTg(sent);

    const ev1 = await runWatchdog(db, POLL, () => {});
    expect(ev1.map((e) => e.name)).toEqual(["okx-1m"]);
    expect(ev1[0]!.kind).toBe("stale");
    expect(sent.texts[0]).toContain("OKX 1m");
    expect(JSON.parse(getSetting(db, "watchdog.state")!)["okx-1m"].stale).toBe(true);

    expect(await runWatchdog(db, POLL, () => {})).toHaveLength(0);

    setCollectorStatus(db, "okx-1m", true);
    const ev3 = await runWatchdog(db, POLL, () => {});
    expect(ev3[0]).toMatchObject({ kind: "recovered", name: "okx-1m" });
  });

  it("silent when disabled", async () => {
    setSetting(db, "watchdog.enabled", "0");
    db.prepare("INSERT OR IGNORE INTO collector_status (name, last_ok_ts) VALUES ('okx-1m', ?)").run(Date.now() - 24 * 3600_000);
    okTg();
    expect(await runWatchdog(db, POLL, () => {})).toHaveLength(0);
  });

  it("skips telegram when bot is not configured", async () => {
    setSetting(db, "tg_bot_token", "");
    setCollectorStatus(db, "okx-1m", true);
    db.prepare("UPDATE collector_status SET last_ok_ts = ? WHERE name = 'okx-1m'").run(Date.now() - 40 * 60_000);
    setSetting(db, "watchdog.state", "");
    const events = await runWatchdog(db, POLL, () => {}); // must not throw without fetch mock
    expect(events.map((e) => e.name)).toContain("okx-1m");
  });
});

describe("target alerts (limit / take-profit)", () => {
  const tg = { botToken: "BOT:TOKEN", chatId: "7" };
  const log = () => {};

  it("limit fires once and re-arms after a 2% pullback", async () => {
    const sent = { texts: [] as string[] };
    okTg(sent);
    setSetting(db, "limit.sellAbove", "73000");
    await runTargetAlerts(db, tg, 73000, log);
    expect(sent.texts.length).toBe(1);
    expect(sent.texts[0]).toContain("цель достигнута");
    await runTargetAlerts(db, tg, 73200, log); // выше — но уже стреляли
    await runTargetAlerts(db, tg, 71700, log); // откат меньше 2% — без перезарядки
    expect(sent.texts.length).toBe(1);
    await runTargetAlerts(db, tg, 71000, log); // ниже 73000×0.98 — взводим
    await runTargetAlerts(db, tg, 73000, log);
    expect(sent.texts.length).toBe(2);
  });

  it("take-profit fires at buy rate + tp%", async () => {
    const sent = { texts: [] as string[] };
    okTg(sent);
    setSetting(db, "position.buyRate", "60000");
    setSetting(db, "position.tpPct", "20");
    await runTargetAlerts(db, tg, 71000, log); // цель 72000
    expect(sent.texts.length).toBe(0);
    await runTargetAlerts(db, tg, 73000, log); // +21.7% ≥ 20%
    expect(sent.texts.length).toBe(1);
    expect(sent.texts[0]).toContain("прибыль ≥ 20%");
  });
});
