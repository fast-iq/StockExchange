import type { DatabaseSync } from "node:sqlite";
import { OKX_SYMBOL } from "../collectors/okx.js";
import { getLatestBcPage, getLatestClose, getSeason, getSetting, setSetting } from "../store/repo.js";
import { computeEffective, type EffectiveSnapshot } from "./effective.js";
import { buildRateHistory, mergeBest, type RatePoint } from "./history.js";
import { decide, type Decision, type DecisionInput, type Verdict } from "./decision.js";
import type { BcPage } from "../collectors/bestchange.js";

export interface Recommendation {
  decision: Decision;
  effective: EffectiveSnapshot;
  spark: RatePoint[];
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

const PREV_KEY = "decisi…**dict";

/**
 * Recommendation v2: все признаки решения (перцентиль, тренд, импульс)
 * считаются по сквозной RUB-серии; прошлый вердикт сохраняется в settings
 * для гистерезиса (анти-флиппинг алертов и UI).
 */
export function buildRecommendation(db: DatabaseSync): Recommendation {
  const hist = buildRateHistory(db, OKX_SYMBOL, 30);
  const spark = mergeBest(hist.zecViaUsdt, hist.zecDirect);
  const effective = effectiveSnapshot(db);
  const current = effective.best?.rate ?? effective.zecUsdt ?? 0;

  const season = getSeason(db, new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10));
  const prev = getSetting(db, PREV_KEY) as Verdict | null;
  const input: DecisionInput = {
    current,
    series30: spark,
    seasonNow: season.at(-1)?.score ?? null,
    season7dAgo: season.at(-8)?.score ?? season[0]?.score ?? null,
    prevVerdict: prev ?? null,
  };
  const decision = decide(input);
  if (decision.verdict !== prev) setSetting(db, PREV_KEY, decision.verdict);
  return { decision, effective, spark };
}
