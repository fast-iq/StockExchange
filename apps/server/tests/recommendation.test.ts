import { describe, expect, it } from "vitest";
import { openDb } from "../src/store/db.js";
import { upsertCandles, insertBcSnapshot } from "../src/store/repo.js";
import { buildRecommendation, bootstrapSpark } from "../src/analytics/recommendation.js";
import type { RatePoint } from "../src/analytics/history.js";

const DAY = 86_400_000;
const NOW = Math.floor(Date.now() / 1000) * 1000;

describe("bootstrapSpark", () => {
  it("prepends synthetic points only while real history is short", () => {
    const spark: RatePoint[] = [{ ts: NOW - DAY, rate: 60000 }];
    const candles = Array.from({ length: 20 }, (_, i) => ({ ts: NOW - (20 - i) * DAY, close: 600 + i }));
    const out = bootstrapSpark(spark, candles, 100);
    expect(out.length).toBeGreaterThan(spark.length);
    expect(out[0]!.ts).toBe(NOW - 20 * DAY);
    expect(out.at(-1)).toEqual(spark[0]);
    // Long real history: untouched (same reference).
    const long: RatePoint[] = Array.from({ length: 30 }, (_, i) => ({ ts: NOW - (30 - i) * DAY, rate: 60000 }));
    expect(bootstrapSpark(long, candles, 100)).toBe(long);
  });
});

describe("buildRecommendation with bootstrap", () => {
  it("catches a spike at the peak even on a fresh DB (no blind hold)", () => {
    const db = openDb(":memory:");
    // 39 дней 1D-свечей: боковик ~610, вчера 630, сегодня всплеск до 850.
    const candles = Array.from({ length: 39 }, (_, day) => {
      const close = day >= 36 ? [620, 630, 850][day - 36]! : 600 + (day % 3) * 10;
      return { ts: NOW - (39 - day) * DAY + DAY / 2, close, open: close, high: close, low: close, volume: 100 };
    });
    upsertCandles(db, "ZEC-USDT", "1D", candles);
    // Один свежий снимок USDT->RUB (множитель есть, истории снимков нет).
    insertBcSnapshot(db, "usdt-trc20-card", NOW - 60_000, [
      { changer: "test", slug: "test", url: "/click.php?id=1", rate: 91.5, fromMin: null, fromMax: null, reserve: 100000, reviews: 10, hasClaim: false },
    ]);
    const rec = buildRecommendation(db);
    expect(rec.decision.percentile30).toBe(100); // пик = максимум bootstrap-ряда
    expect(rec.decision.verdict).toBe("sell_now"); // z-всплеск + вершина + перегретая неделя
    expect(rec.decision.reasons.some((r) => r.includes("приближённые"))).toBe(true);
    expect(rec.spark.length).toBeLessThanOrEqual(31); // метричное окно — строго 30 дней (31 грань)
    const last = rec.spark.at(-1)!.ts;
    expect(rec.decision.best30Ts!).toBeGreaterThanOrEqual(last - 31 * DAY);
  });

  it("after the retracement the verdict cools down but is not blind", () => {
    const db = openDb(":memory:");
    const candles = Array.from({ length: 40 }, (_, day) => {
      const close = day >= 36 ? [620, 630, 850, 710][day - 36]! : 600 + (day % 3) * 10;
      return { ts: NOW - (40 - day) * DAY + DAY / 2, close, open: close, high: close, low: close, volume: 100 };
    });
    upsertCandles(db, "ZEC-USDT", "1D", candles);
    insertBcSnapshot(db, "usdt-trc20-card", NOW - 60_000, [
      { changer: "test", slug: "test", url: "/click.php?id=1", rate: 91.5, fromMin: null, fromMax: null, reserve: 100000, reviews: 10, hasClaim: false },
    ]);
    const rec = buildRecommendation(db);
    expect(rec.decision.regime).not.toBeNull(); // движок видит историю
    expect(rec.decision.vsBest30!).toBeLessThan(-10); // и помнит пик 850
  });
});
