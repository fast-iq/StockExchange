import { describe, expect, it } from "vitest";
import { openDb } from "../src/store/db.js";
import { insertBcSnapshot, setSetting, getSetting } from "../src/store/repo.js";
import { upsertCandles } from "../src/store/repo.js";
import { buildRateHistory } from "../src/analytics/history.js";

const NOW = Date.now();
const MIN = 60_000;

function seed() {
  const db = openDb(":memory:");
  // OKX 1H candles: close = 700 everywhere, last 8 days.
  const candles = [];
  for (let i = 0; i < 8 * 24; i++) {
    const ts = NOW - (8 * 24 - i) * 60 * MIN;
    candles.push({ ts, open: 700, high: 701, low: 699, close: 700, volume: 10 });
  }
  upsertCandles(db, "ZEC-USDT", "1H", candles);
  // BestChange snapshots every 10 min for 8 days: usdt card 90→95 linear, sbp slightly worse.
  const nSnaps = 8 * 144;
  for (let i = 0; i < nSnaps; i++) {
    const ts = NOW - (nSnaps - i) * 10 * MIN;
    const card = 90 + (5 * i) / nSnaps;
    const sbp = card - 0.5;
    insertBcSnapshot(db, "usdt-trc20-card", ts, [{ changer: "A", slug: "a", url: "/click.php?id=1", rate: card, fromMin: 10, fromMax: 1000, reserve: 1e6, reviews: 100, hasClaim: false }]);
    insertBcSnapshot(db, "usdt-trc20-sbp", ts, [{ changer: "B", slug: "b", url: "/click.php?id=2", rate: sbp, fromMin: 10, fromMax: 1000, reserve: 1e6, reviews: 50, hasClaim: false }]);
    insertBcSnapshot(db, "zec-card", ts, [{ changer: "C", slug: "c", url: "/click.php?id=3", rate: 60000 + i, fromMin: 1, fromMax: 10, reserve: 1e6, reviews: 10, hasClaim: false }]);
  }
  return db;
}

describe("buildRateHistory", () => {
  const db = seed();
  const h = buildRateHistory(db, "ZEC-USDT", 7);

  it("returns card/sbp snapshot streams", () => {
    expect(h.usdtCard.length).toBeGreaterThan(100);
    expect(h.usdtSbp.length).toBeGreaterThan(100);
    expect(h.usdtCard[0]!.rate).toBeGreaterThan(90);
  });

  it("usdtRub is best-of at each snapshot", () => {
    for (const p of h.usdtRub.slice(0, 50)) {
      expect(p.rate).toBeGreaterThanOrEqual(89.5);
    }
  });

  it("zecViaUsdt multiplies candle close by best USDT rate", () => {
    expect(h.zecViaUsdt.length).toBeGreaterThan(100);
    const last = h.zecViaUsdt[h.zecViaUsdt.length - 1]!;
    // close=700, best usdt ~95 -> ~66500
    expect(last.rate).toBeGreaterThan(60_000);
    expect(last.rate).toBeLessThan(70_000);
  });

  it("downsamples to MAX_POINTS for long ranges", () => {
    const year = buildRateHistory(db, "ZEC-USDT", 730);
    for (const s of [year.usdtCard, year.usdtRub, year.zecViaUsdt]) expect(s.length).toBeLessThanOrEqual(2000);
  });
});

describe("settings storage", () => {
  it("round-trips and overwrites", () => {
    const db = openDb(":memory:");
    expect(getSetting(db, "tg_bot_token")).toBeNull();
    setSetting(db, "tg_bot_token", "123:abc");
    expect(getSetting(db, "tg_bot_token")).toBe("123:abc");
    setSetting(db, "tg_bot_token", "456:def");
    expect(getSetting(db, "tg_bot_token")).toBe("456:def");
  });
});
