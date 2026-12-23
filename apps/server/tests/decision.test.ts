import { describe, expect, it } from "vitest";
import { decide, percentileOf, pctChange } from "../src/analytics/decision.js";
import type { RatePoint } from "../src/analytics/history.js";

const NOW = Date.now();
const series = (vals: number[]): RatePoint[] => vals.map((rate, i) => ({ ts: NOW - (vals.length - i) * 10 * 60_000, rate }));

describe("percentileOf", () => {
  it("returns null on short history", () => {
    expect(percentileOf(series([1, 2, 3]), 2)).toBeNull();
  });
  it("computes rank", () => {
    const s = series(Array.from({ length: 100 }, (_, i) => i));
    expect(percentileOf(s, 50)).toBe(51);
    expect(percentileOf(s, 99)).toBe(100);
  });
});

describe("decide", () => {
  const base = { chg1h: null, chg24h: null, chg7d: null, seasonNow: 50, season7dAgo: 50 };

  it("sell_now: high percentile + falling from highs", () => {
    const s = series(Array.from({ length: 100 }, (_, i) => 80 + (i % 10)));
    const d = decide({ ...base, current: 89.5, series30: s, chg24h: -6, chg1h: -2.5 });
    expect(d.verdict).toBe("sell_now");
    expect(d.reasons.some((r) => r.includes("вершин"))).toBe(true);
    expect(d.reasons.some((r) => r.includes("падение") || r.includes("Падение"))).toBe(true);
  });

  it("not_sell: low percentile", () => {
    const s = series(Array.from({ length: 100 }, (_, i) => i));
    const d = decide({ ...base, current: 5, series30: s });
    expect(d.verdict).toBe("not_sell");
    expect(d.percentile30).toBeLessThanOrEqual(25);
  });

  it("hold: middle of range, no momentum", () => {
    const s = series(Array.from({ length: 100 }, (_, i) => 100 + (i % 20)));
    const d = decide({ ...base, current: 110, series30: s });
    expect(["hold", "sell_plan"]).toContain(d.verdict);
  });

  it("short history still gives a verdict with a warning", () => {
    const d = decide({ ...base, current: 100, series30: series([90, 100, 95]) });
    expect(d.percentile30).toBeNull();
    expect(d.verdict).toBe("hold");
    expect(d.reasons.some((r) => r.includes("короткая"))).toBe(true);
  });

  it("vsBest30 is negative or zero", () => {
    const s = series(Array.from({ length: 100 }, (_, i) => i));
    const d = decide({ ...base, current: 90, series30: s });
    expect(d.best30).toBe(99);
    expect(d.vsBest30!).toBeLessThan(0);
  });
});

describe("pctChange", () => {
  it("computes percent and guards zero/null", () => {
    expect(pctChange(100, 110)).toBeCloseTo(10);
    expect(pctChange(0, 5)).toBeNull();
    expect(pctChange(null, 5)).toBeNull();
  });
});
