import Fastify, { type FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerApi } from "../src/api.js";
import { openDb } from "../src/store/db.js";
import { insertBcSnapshot, getSetting, setSetting, upsertCandles, upsertSeason } from "../src/store/repo.js";
import type { BcRate } from "../src/collectors/bestchange.js";

const DAY = 86_400_000;
const TOKEN = "***";

let db: DatabaseSync;
let app: FastifyInstance;

function bc(changer: string, slug: string, rate: number): BcRate {
  return { changer, slug, url: `/click.php?id=${rate}`, rate, fromMin: 0.1, fromMax: 100, reserve: 1e6, reviews: 10, hasClaim: false };
}

beforeAll(async () => {
  db = openDb(":memory:");
  const now = Date.now();
  // 40 ascending daily candles ending near the top of the range
  upsertCandles(
    db,
    "ZEC-USDT",
    "1D",
    Array.from({ length: 40 }, (_, i) => ({ ts: now - (39 - i) * DAY, open: 600 + i * 3, high: 615 + i * 3, low: 595 + i * 3, close: 605 + i * 3, volume: 1000 + i })),
  );
  upsertCandles(
    db,
    "ZEC-USDT",
    "1H",
    Array.from({ length: 48 }, (_, i) => ({ ts: now - (47 - i) * 3_600_000, open: 720, high: 730, low: 715, close: 720 + i * 0.2, volume: 50 })),
  );
  upsertCandles(
    db,
    "ZEC-USDT",
    "4H",
    Array.from({ length: 240 }, (_, i) => ({ ts: now - (239 - i) * 4 * 3_600_000, open: 650, high: 680, low: 640, close: 650 + i * 0.3, volume: 200 })),
  );
  insertBcSnapshot(db, "zec-card", now, [bc("GoldenWhale", "goldenwhale", 73000), bc("Troy", "troychange", 72000)]);
  insertBcSnapshot(db, "usdt-trc20-card", now, [bc("UsdtCard", "usdtcard", 95)]);
  insertBcSnapshot(db, "usdt-trc20-sbp", now, [bc("UsdtSbp", "usdtsbp", 94)]);
  for (let i = 1; i < 40; i++) {
    insertBcSnapshot(db, "zec-card", now - i * DAY, [bc("GWold", "goldenwhale", 70000 + i * 100)]);
    insertBcSnapshot(db, "usdt-trc20-card", now - i * DAY, [bc("UCard", "usdtcard", 94 + (i % 3))]);
  }
  upsertSeason(db, Array.from({ length: 15 }, (_, i) => ({ day: new Date(now - (14 - i) * DAY).toISOString().slice(0, 10), score: 70 + i })));

  app = Fastify();
  registerApi(app, db, {
    port: 0,
    host: "127.0.0.1",
    dbPath: ":memory:",
    adminToken: TOKEN,
    poll: { okx1mMs: 60_000, okx1h1dMs: 600_000, bestchangeMs: 600_000, seasonMs: 21_600_000 },
    backup: { dir: "/tmp/sx-test-backups", keepDays: 14, enabled: false },
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  db.close();
  vi.unstubAllGlobals();
});

const auth = { headers: { "x-auth-token": TOKEN } };

describe("API guard", () => {
  it("health and meta are public", async () => {
    expect((await app.inject("/api/health")).statusCode).toBe(200);
    const meta = await app.inject("/api/meta");
    expect(meta.statusCode).toBe(200);
    expect(meta.json().endpoints).toContain("/api/recommendation");
  });

  it("protected endpoints require the token", async () => {
    expect((await app.inject("/api/status")).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/status", headers: { "x-auth-token": "nope" } })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/status", ...auth })).statusCode).toBe(200);
  });
});

describe("API data endpoints", () => {
  it("candles: default tf, bad tf, clamped days", async () => {
    const ok = (await app.inject({ url: "/api/candles?tf=1D&days=90", ...auth })).json();
    expect(ok.rows).toHaveLength(40);
    expect(ok.symbol).toBe("ZEC-USDT");
    const bad = (await app.inject({ url: "/api/candles?tf=7s", ...auth })).json();
    expect(bad.error).toMatch(/tf must be/);
    expect(bad.rows).toEqual([]);
    const clamped = (await app.inject({ url: "/api/candles?tf=1D&days=99999", ...auth })).json();
    expect(clamped.rows.length).toBeGreaterThan(0);
  });

  it("withdraw/latest: three pages, best first, url passed through", async () => {
    const j = (await app.inject({ url: "/api/withdraw/latest", ...auth })).json();
    expect(Object.keys(j).sort()).toEqual(["usdt-trc20-card", "usdt-trc20-sbp", "zec-card"]);
    expect(j["zec-card"].best.changer).toBe("GoldenWhale");
    expect(j["zec-card"].rows[0].url).toMatch(/^\/click\.php/);
    expect(j["usdt-trc20-sbp"].best.rate).toBe(94);
  });

  it("season/effective/rates-history/recommendation shapes", async () => {
    const season = (await app.inject({ url: "/api/season?days=30", ...auth })).json();
    expect(season.latest.score).toBe(84);
    expect(season.series).toHaveLength(15);

    const eff = (await app.inject({ url: "/api/effective", ...auth })).json();
    expect(eff.best.rate).toBeGreaterThan(60_000);

    const hist = (await app.inject({ url: "/api/rates/history?days=30", ...auth })).json();
    expect(hist.zecViaUsdt.length).toBeGreaterThan(10);

    const rec = (await app.inject({ url: "/api/recommendation", ...auth })).json();
    expect(["sell_now", "sell_plan", "hold", "not_sell"]).toContain(rec.decision.verdict);
    expect(rec.spark.length).toBeGreaterThan(10);
  });
});

describe("API settings", () => {
  it("GET exposes toggles, no secrets", async () => {
    const j = (await app.inject({ url: "/api/settings", ...auth })).json();
    expect(j.telegram.botTokenSet).toBe(false);
    expect(j.alerts.enabled).toBe(true);
    expect(j.watchdog.enabled).toBe(true);
  });

  it("POST stores telegram config with masked token; token never leaks", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/settings",
      ...auth,
      payload: { telegram: { botToken: "ZETKN-SECRET-TOKEN-9999", chatId: "42" }, alerts: { enabled: false }, watchdog: { enabled: false } },
    });
    const j = res.json();
    expect(j.telegram.botTokenSet).toBe(true);
    expect(j.telegram.chatId).toBe("42");
    expect(j.telegram.botTokenMask).toContain("ZETK");
    expect(res.body).not.toContain("SECRET-TOKEN");
    expect(j.alerts.enabled).toBe(false);
    expect(j.watchdog.enabled).toBe(false);
    // restore defaults for other tests
    await app.inject({ method: "POST", url: "/api/settings", ...auth, payload: { alerts: { enabled: true }, watchdog: { enabled: true } } });
  });

  it("telegram-test sends and reports failures", async () => {
    const calls: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? "") });
      return { json: async () => ({ ok: true }) } as Response;
    });
    const ok = (await app.inject({ method: "POST", url: "/api/settings/telegram-test", ...auth })).json();
    expect(ok).toEqual({ ok: true });
    expect(calls[0]!.url).toContain("api.telegram.org/botZETKN-SECRET-TOKEN-9999");
    expect(calls[0]!.body).toContain('"chat_id":"42"');

    vi.stubGlobal("fetch", async () => ({ json: async () => ({ ok: false, description: "bot was kicked" }) }) as Response);
    const bad = (await app.inject({ method: "POST", url: "/api/settings/telegram-test", ...auth })).json();
    expect(bad).toEqual({ ok: false, error: "bot was kicked" });
    vi.unstubAllGlobals();
  });

  it("settings writes land in DB (single source of truth)", async () => {
    expect(getSetting(db, "tg_chat_id")).toBe("42");
  });
});
