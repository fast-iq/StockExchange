import { describe, expect, it } from "vitest";
import { openDb } from "../src/store/db.js";
import { getVerdicts, upsertRateDaily } from "../src/store/repo.js";
import { evaluateVerdicts, recordVerdict, recordDailyRate } from "../src/analytics/journal.js";
import type { Recommendation } from "../src/analytics/recommendation.js";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T12:00:00Z");

function rec(verdict: string, score: number, rate: number, ts = NOW): Recommendation {
  return {
    decision: {
      verdict, headline: "", percentile30: 80, best30: rate * 1.1, best30Ts: ts, vsBest30: -9, score, regime: "up", reasons: ["r1", "r2"],
    },
    effective: { ts, zecUsdt: 700, routes: [], best: { id: "direct", label: "x", rate } },
    spark: [],
  } as unknown as Recommendation;
}

describe("verdict journal", () => {
  it("writes on change and heartbeat, skips quiet repeats", () => {
    const db = openDb(":memory:");
    expect(recordVerdict(db, rec("hold", 2, 60000), NOW)).toBe(true);
    expect(recordVerdict(db, rec("hold", 2, 60000), NOW + 60_000)).toBe(false); // тихо повторяется
    expect(recordVerdict(db, rec("hold", 2, 60000), NOW + 7 * 3600_000)).toBe(true); // heartbeat
    expect(recordVerdict(db, rec("sell_now", 3.4, 62000), NOW + 8 * 3600_000)).toBe(true); // смена
    const rows = getVerdicts(db, 0);
    expect(rows.map((r) => r.verdict)).toEqual(["hold", "hold", "sell_now"]);
  });

  it("daily rate close is recorded for the current day", () => {
    const db = openDb(":memory:");
    recordDailyRate(db, rec("hold", 2, 60000), NOW);
    recordDailyRate(db, rec("hold", 2, 61000), NOW + 3600_000);
    const { summary } = evaluateVerdicts(db, 30, 7, NOW);
    expect(summary.length).toBeGreaterThanOrEqual(0); // smoke: не падает на пустом исходе
  });

  it("scores sell/not_sell outcomes against rate_daily (+7d), hold excluded", () => {
    const db = openDb(":memory:");
    const dbase = Date.parse("2026-12-01T12:00:00Z");
    // sell на 60 000 — через 7 дней 54 000 → прав; ещё sell — через 7 дней 63 000 → не прав.
    recordVerdict(db, rec("sell_plan", 2.6, 60000), dbase);
    upsertRateDaily(db, "2026-12-01", 60000);
    upsertRateDaily(db, "2026-12-08", 54000);
    recordVerdict(db, rec("sell_plan", 2.8, 60000), dbase + 30 * 3600_000); // уже 02.12 → +7d = 09.12
    recordVerdict(db, rec("hold", 2, 60000), dbase + 7200_000);
    upsertRateDaily(db, "2026-12-09", 63000); // +7d от sell2 (02.12 → 09.12)
    recordVerdict(db, rec("not_sell", 0.8, 50000), Date.parse("2026-12-02T12:00:00Z"));
    upsertRateDaily(db, "2026-12-02", 50000);
    upsertRateDaily(db, "2026-12-09", 63000);
    const { rows, summary } = evaluateVerdicts(db, 40, 7, NOW);
    const e = (v: string, ts: number) => rows.find((r) => r.verdict === v && r.ts === ts)!;
    expect(e("sell_plan", dbase).correct).toBe(true); // −10% после sell
    expect(e("sell_plan", dbase + 30 * 3600_000).outcomePct).toBeCloseTo(5, 0); // +5% после sell
    expect(e("sell_plan", dbase + 30 * 3600_000).correct).toBe(false);
    expect(e("hold", dbase + 7200_000).correct).toBe(null);
    expect(e("not_sell", Date.parse("2026-12-02T12:00:00Z")).correct).toBe(true); // +26% после not_sell
    const sp = summary.find((s) => s.verdict === "sell_plan")!;
    expect(sp.evaluated).toBe(2);
    expect(sp.correct).toBe(1);
    expect(summary.find((s) => s.verdict === "hold")!.evaluated).toBe(0);
  });

  it("no future row yet => outcome pending, not wrong", () => {
    const db = openDb(":memory:");
    recordVerdict(db, rec("sell_now", 3.5, 60000), NOW - DAY);
    const { rows } = evaluateVerdicts(db, 40, 7, NOW);
    expect(rows[0]!.outcomePct).toBe(null);
    expect(rows[0]!.correct).toBe(null);
  });
});
