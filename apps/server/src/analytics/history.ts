import type { DatabaseSync } from "node:sqlite";
import { getBestRateSnapshots, getCandles } from "../store/repo.js";
import type { OkxTf } from "../collectors/okx.js";

export interface RatePoint {
  ts: number;
  rate: number;
}

export interface RateHistory {
  days: number;
  /** USDT (TRC-20) -> RUB card, best exchanger per snapshot. */
  usdtCard: RatePoint[];
  /** USDT (TRC-20) -> RUB via SBP. */
  usdtSbp: RatePoint[];
  /** USDT -> RUB, best of card/SBP at snapshot time. */
  usdtRub: RatePoint[];
  /** ZEC -> RUB directly via BestChange. */
  zecDirect: RatePoint[];
  /** ZEC -> USDT (exchange close) -> RUB (best USDT quote), snapshot-aligned. */
  zecViaUsdt: RatePoint[];
}

const DAY = 86_400_000;
const MAX_POINTS = 2000;

function tfForDays(days: number): OkxTf {
  if (days <= 1) return "5m";
  if (days <= 7) return "1H";
  if (days <= 31) return "4H";
  return "1D";
}

/**
 * Walk a monotonic cursor over ASC candles and return the close at or before
 * `ts`; cursor is updated in place so a full scan is O(n + m).
 */
function closeAt(closes: Array<{ ts: number; close: number }>, ts: number, cursor: { i: number }): number | null {
  if (closes.length === 0) return null;
  while (cursor.i < closes.length - 1 && closes[cursor.i + 1]!.ts <= ts) cursor.i++;
  return closes[cursor.i]!.ts <= ts ? closes[cursor.i]!.close : null;
}

/** Downsample to <= max points, keeping the max (best) rate per chunk. */
function decimate(points: RatePoint[], max = MAX_POINTS): RatePoint[] {
  if (points.length <= max) return points;
  const chunk = Math.ceil(points.length / max);
  const out: RatePoint[] = [];
  for (let i = 0; i < points.length; i += chunk) {
    let best: RatePoint | null = null;
    for (const p of points.slice(i, i + chunk)) if (!best || p.rate > best.rate) best = p;
    if (best) out.push(best);
  }
  return out;
}

/** Merge card/SBP snapshot streams into best-of-USDT stream. */
export function mergeBest(card: RatePoint[], sbp: RatePoint[]): RatePoint[] {
  const map = new Map<number, number>();
  for (const p of [...card, ...sbp]) {
    const cur = map.get(p.ts);
    if (cur === undefined || p.rate > cur) map.set(p.ts, p.rate);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([ts, rate]) => ({ ts, rate }));
}

export function buildRateHistory(db: DatabaseSync, symbol: string, days: number): RateHistory {
  const fromTs = Date.now() - days * DAY;
  const usdtCard = getBestRateSnapshots(db, "usdt-trc20-card", fromTs).map((s) => ({ ts: s.ts, rate: s.best }));
  const usdtSbp = getBestRateSnapshots(db, "usdt-trc20-sbp", fromTs).map((s) => ({ ts: s.ts, rate: s.best }));
  const zecDirect = getBestRateSnapshots(db, "zec-card", fromTs).map((s) => ({ ts: s.ts, rate: s.best }));
  const usdtRub = mergeBest(usdtCard, usdtSbp);

  const candles = getCandles(db, symbol, tfForDays(days), fromTs - DAY, Date.now());
  const zecViaUsdt: RatePoint[] = [];
  if (candles.length > 0) {
    const cursor = { i: 0 };
    for (const p of usdtRub) {
      const close = closeAt(candles, p.ts, cursor);
      if (close !== null) zecViaUsdt.push({ ts: p.ts, rate: close * p.rate });
    }
  }

  return {
    days,
    usdtCard: decimate(usdtCard),
    usdtSbp: decimate(usdtSbp),
    usdtRub: decimate(usdtRub),
    zecDirect: decimate(zecDirect),
    zecViaUsdt: decimate(zecViaUsdt),
  };
}
