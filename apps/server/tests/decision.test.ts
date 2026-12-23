import { describe, expect, it } from "vitest";
import { applyHysteresis, decide, dailyCloses, percentileOf, pctChange, valueAt } from "../src/analytics/decision.js";
import type { RatePoint } from "../src/analytics/history.js";

const DAY = 86_400_000;
const NOW = Date.now();

/** Daily points with drift + deterministic zigzag noise (ZEC-like). */
function daily(days: number, start: number, drift: number, noiseAmp: number): RatePoint[] {
  const noise = [1.7, -1.2, 2.1, -1.9, 0.8, -2.3, 1.4, -0.6, 2.4, -1.5];
  const out: RatePoint[] = [];
  let v = start;
  for (let i = 0; i < days; i++) {
    if (i > 0) v = v * (1 + drift / 100 + (noise[i % noise.length]! * noiseAmp) / 100);
    out.push({ ts: NOW - (days - i) * DAY, rate: v });
  }
  return out;
}

describe("percentileOf / pctChange / valueAt / dailyCloses", () => {
  it("percentile null on short history, rank otherwise", () => {
    const short: RatePoint[] = [1, 2, 3].map((rate, i) => ({ ts: NOW - i * 1000, rate }));
    expect(percentileOf(short, 2)).toBeNull();
    const s = Array.from({ length: 100 }, (_, i) => ({ ts: NOW - (100 - i) * 1000, rate: i }));
    expect(percentileOf(s, 50)).toBe(51);
  });
  it("pctChange guards null/zero", () => {
    expect(pctChange(100, 110)).toBeCloseTo(10);
    expect(pctChange(0, 5)).toBeNull();
    expect(pctChange(null, 5)).toBeNull();
  });
  it("valueAt returns last <= ts", () => {
    const s: RatePoint[] = [{ ts: 100, rate: 5 }, { ts: 200, rate: 6 }];
    expect(valueAt(s, 150)).toBe(5);
    expect(valueAt(s, 250)).toBe(6);
    expect(valueAt(s, 50)).toBeNull();
  });
  it("dailyCloses keeps last value per day", () => {
    const s: RatePoint[] = [
      { ts: 1 * DAY + 1, rate: 1 }, { ts: 1 * DAY + 2, rate: 2 },
      { ts: 2 * DAY + 1, rate: 3 },
    ];
    expect(dailyCloses(s)).toEqual([2, 3]);
  });
});

/** Perfect alternation 99.4/100.6 (ASC) — flat regime, sigma from zigzag returns. */
function zigzag(n: number): RatePoint[] {
  return Array.from({ length: n }, (_, i) => ({ ts: NOW - (n - i) * DAY, rate: i % 2 ? 100.6 : 99.4 }));
}

describe("decide v2", () => {
  const base = { seasonNow: 50, season7dAgo: 50 };

  it("short history: neutral hold, no fake signal", () => {
    const s: RatePoint[] = [1, 2, 3].map((rate, i) => ({ ts: NOW - i * DAY, rate }));
    const d = decide({ ...base, current: 2, series30: s });
    expect(d.verdict).toBe("hold");
    expect(d.score).toBe(2);
    expect(d.percentile30).toBeNull();
    expect(d.regime ?? null).toBeNull();
    expect(d.reasons.some((r) => r.includes("короткая"))).toBe(true);
  });

  it("downtrend: exit in parts, NOT anchored not_sell", () => {
    const s = daily(30, 100, -1.5, 1);
    const d = decide({ ...base, current: s[s.length - 1]!.rate, series30: s });
    expect(d.regime).toBe("down");
    expect(["sell_plan", "sell_now"]).toContain(d.verdict);
    expect(d.reasons.some((r) => r.includes("частями"))).toBe(true);
  });

  it("uptrend: let profits run (hold) even at high percentile", () => {
    const s = daily(30, 60, 2, 0.8);
    const d = decide({ ...base, current: s[s.length - 1]!.rate, series30: s });
    expect(d.regime).toBe("up");
    expect(["hold", "sell_plan"]).toContain(d.verdict);
    expect(d.reasons.some((r) => r.includes("держать"))).toBe(true);
  });

  it("spike at the top of range: sell_now", () => {
    const s = daily(30, 100, 0.5, 0.35);
    const last = s[s.length - 1]!;
    const spiked: RatePoint[] = [...s.slice(0, -1), { ts: last.ts, rate: last.rate * 1.15 }];
    const d = decide({ ...base, current: spiked[spiked.length - 1]!.rate, series30: spiked });
    expect(d.verdict).toBe("sell_now");
    expect(d.percentile30).toBeGreaterThanOrEqual(85);
  });

  it("capitulation dump in the low zone: wait for the bounce", () => {
    const s = daily(30, 100, -0.5, 1);
    const last = s[s.length - 1]!;
    const dumped: RatePoint[] = [...s.slice(0, -1), { ts: last.ts, rate: last.rate * 0.9 }];
    const d = decide({ ...base, current: dumped[dumped.length - 1]!.rate, series30: dumped });
    expect(d.verdict).toBe("not_sell");
    expect(d.reasons.some((r) => r.includes("капитуляцию"))).toBe(true);
  });

  it("flat market, mid range: hold", () => {
    const s = zigzag(30);
    const d = decide({ ...base, current: 100, series30: s });
    expect(d.regime).toBe("flat");
    expect(d.percentile30).toBe(50);
    expect(d.verdict).toBe("hold");
  });

  it("fear season lowers urgency by 0.3", () => {
    const s = zigzag(30);
    const cur = 100;
    const neutral = decide({ ...base, current: cur, series30: s });
    const fear = decide({ current: cur, series30: s, seasonNow: 20, season7dAgo: 20 });
    expect(fear.score).toBeCloseTo(neutral.score - 0.3, 2);
  });
});

describe("applyHysteresis", () => {
  it("holds adjacent band change without margin", () => {
    expect(applyHysteresis(2.6, "hold")).toEqual({ verdict: "hold", held: true }); // band sell_plan, но мало
    expect(applyHysteresis(2.7, "hold")).toEqual({ verdict: "sell_plan", held: false });
    expect(applyHysteresis(2.5, "sell_plan")).toEqual({ verdict: "sell_plan", held: true }); // band hold, но мало
    expect(applyHysteresis(2.4, "sell_plan")).toEqual({ verdict: "hold", held: false });
  });
  it("multi-band jump switches immediately, same band is a no-op", () => {
    expect(applyHysteresis(3.5, "hold")).toEqual({ verdict: "sell_now", held: false });
    expect(applyHysteresis(2.0, "hold")).toEqual({ verdict: "hold", held: false });
    expect(applyHysteresis(2.0, null)).toEqual({ verdict: "hold", held: false });
  });
});
