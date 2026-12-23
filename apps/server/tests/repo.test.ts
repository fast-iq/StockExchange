import { describe, expect, it } from "vitest";
import { openDb } from "../src/store/db.js";
import { getLatestBcPage, insertBcSnapshot, upsertCandles, upsertSeason, getCandles, getLatestClose } from "../src/store/repo.js";

describe("sqlite repo", () => {
  const db = openDb(":memory:");

  it("upserts candles idempotently", () => {
    const rows = [{ ts: 1000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }];
    expect(upsertCandles(db, "ZEC-USDT", "1m", rows)).toBe(1);
    upsertCandles(db, "ZEC-USDT", "1m", [{ ...rows[0]!, close: 1.7 }]); // in-progress candle update
    const all = getCandles(db, "ZEC-USDT", "1m", 0, 9999);
    expect(all).toHaveLength(1);
    expect(all[0]!.close).toBe(1.7);
    expect(getLatestClose(db, "ZEC-USDT", "1m")?.close).toBe(1.7);
  });

  it("stores bc snapshots and returns the latest", () => {
    const r1 = [{ changer: "A", slug: "a", url: "/click.php?id=1", rate: 100, fromMin: 1, fromMax: 10, reserve: 1000, reviews: 5, hasClaim: false }];
    insertBcSnapshot(db, "zec-card", 111, r1);
    insertBcSnapshot(db, "zec-card", 222, [{ ...r1[0]!, rate: 120 }]);
    const latest = getLatestBcPage(db, "zec-card");
    expect(latest).toHaveLength(1);
    expect(latest[0]!.rate).toBe(120);
    expect(latest[0]!.ts).toBe(222);
    expect(latest[0]!.url).toBe("/click.php?id=1");
  });

  it("upserts season by day", () => {
    upsertSeason(db, [{ day: "2026-12-01", score: 30 }]);
    upsertSeason(db, [{ day: "2026-12-01", score: 45 }]);
    expect(getCandles(db, "none", "1m", 0, 0)).toEqual([]);
    const s = db.prepare("SELECT score FROM season WHERE day = '2026-12-01'").get() as { score: number };
    expect(s.score).toBe(45);
  });
});
