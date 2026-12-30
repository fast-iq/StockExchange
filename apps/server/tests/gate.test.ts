import { describe, expect, it } from "vitest";
import { medianClose, parseGateBody } from "../src/collectors/gate.js";
import { decide } from "../src/analytics/decision.js";
import type { RatePoint } from "../src/analytics/history.js";

const DAY = 86_400_000;

describe("gate collector", () => {
  it("parses gate candle rows (sec ts, close=[2], open=[5])", () => {
    const rows = parseGateBody([
      ["1798588800", "11939196.13", "865.8", "963.7", "863.11", "944.54", "30454.02", true],
      ["1798502400", "25544982.71", "817.99", "891.69", "808.75", "865.8", "30454.02", "true"],
      ["junk"],
    ]);
    expect(rows.length).toBe(2);
    expect(rows[0]!.ts).toBe(1798502400 * 1000); // ascending
    expect(rows[1]!.close).toBe(865.8);
    expect(rows[0]!.open).toBe(865.8);
    expect(rows[1]!.low).toBe(863.11);
  });
});

describe("medianClose", () => {
  it("odd/even/empty/single", () => {
    expect(medianClose([800, 710, 720])).toBe(720);
    expect(medianClose([700, 720])).toBe(710);
    expect(medianClose([715])).toBe(715);
    expect(medianClose([])).toBe(null);
    expect(medianClose([NaN, 700])).toBe(700);
  });
});

describe("decision liquidity", () => {
  const NOW = Date.now();
  const series: RatePoint[] = Array.from({ length: 40 }, (_, i) => ({ ts: NOW - (40 - i) * DAY, rate: 60000 + (i % 5) * 100 }));
  const base = { current: 60400, series30: series, seasonNow: null, season7dAgo: null };

  it("tiny reserve weakens the signal", () => {
    const strong = decide({ ...base });
    const weak = decide({ ...base, bestLiquidityZec: 1.5 });
    expect(weak.score).toBeCloseTo(strong.score - 1.0, 1);
    expect(weak.reasons.some((r) => r.includes("Резерв лучшего маршрута"))).toBe(true);
  });

  it("moderate reserve suggests tranching", () => {
    const d = decide({ ...base, bestLiquidityZec: 5 });
    expect(d.reasons.some((r) => r.includes("планируй выход частями"))).toBe(true);
  });

  it("ample reserve changes nothing", () => {
    expect(decide({ ...base, bestLiquidityZec: 500 }).score).toBe(decide({ ...base }).score);
  });
});
