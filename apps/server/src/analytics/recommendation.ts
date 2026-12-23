import type { DatabaseSync } from "node:sqlite";
import { OKX_SYMBOL } from "../collectors/okx.js";
import { getCandles, getLatestBcPage, getLatestClose, getSeason } from "../store/repo.js";
import { computeEffective, type EffectiveSnapshot } from "./effective.js";
import { buildRateHistory, mergeBest, type RatePoint } from "./history.js";
import { decide, pctChange, type Decision, type DecisionInput } from "./decision.js";
import type { BcPage } from "../collectors/bestchange.js";

const DAY = 86_400_000;

export interface Recommendation {
  decision: Decision;
  effective: EffectiveSnapshot;
  spark: RatePoint[];
}

function closeNear(candles: Array<{ ts: number; close: number }>, ts: number): number | null {
  for (let i = candles.length - 1; i >= 0; i--) if (candles[i]!.ts <= ts) return candles[i]!.close;
  return null;
}

export function effectiveSnapshot(db: DatabaseSync): EffectiveSnapshot {
  const lastClose = getLatestClose(db, OKX_SYMBOL, "1m") ?? getLatestClose(db, OKX_SYMBOL, "1H") ?? getLatestClose(db, OKX_SYMBOL, "1D");
  const bestOf = (page: BcPage): number | null => getLatestBcPage(db, page)[0]?.rate ?? null;
  return computeEffective(Date.now(), lastClose?.close ?? null, {
    direct: bestOf("zec-card"),
    usdtCard: bestOf("usdt-trc20-card"),
    usdtSbp: bestOf("usdt-trc20-sbp"),
  });
}

export function buildRecommendation(db: DatabaseSync): Recommendation {
  const now = Date.now();
  const effective = effectiveSnapshot(db);
  const hist = buildRateHistory(db, OKX_SYMBOL, 30);
  const spark = mergeBest(hist.zecViaUsdt, hist.zecDirect);
  const current = effective.best?.rate ?? effective.zecUsdt ?? 0;

  const h1 = getCandles(db, OKX_SYMBOL, "1H", now - 2 * DAY, now);
  const d1 = getCandles(db, OKX_SYMBOL, "1D", now - 12 * DAY, now);
  const nowC = closeNear(h1, now) ?? closeNear(d1, now);
  const season = getSeason(db, new Date(now - 10 * DAY).toISOString().slice(0, 10));
  const input: DecisionInput = {
    current,
    series30: spark,
    chg1h: pctChange(closeNear(h1, now - 60 * 60_000), nowC),
    chg24h: pctChange(closeNear(h1, now - DAY), nowC),
    chg7d: pctChange(closeNear(d1, now - 7 * DAY), nowC),
    seasonNow: season.at(-1)?.score ?? null,
    season7dAgo: season.at(-8)?.score ?? season[0]?.score ?? null,
  };
  return { decision: decide(input), effective, spark };
}
