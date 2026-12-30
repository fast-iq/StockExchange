export interface EffectiveRoute {
  id: string;
  label: string;
  /** RUB per 1 ZEC along this route, null when a leg is missing. */
  rate: number | null;
}

export interface EffectiveSnapshot {
  ts: number;
  zecUsdt: number | null;
  routes: EffectiveRoute[];
  best: EffectiveRoute | null;
  /** Exit liquidity behind `best` (reserve of the winning BC quote, ZEC-equivalent). */
  liquidity: { reserveZec: number | null } | null;
}

/**
 * Effective ZEC -> RUB rate along all supported routes.
 * `direct` is the best BestChange ZEC->card quote; the USDT routes multiply
 * the exchange price by the best USDT->RUB quote on the corresponding page.
 */
export function computeEffective(
  ts: number,
  zecUsdt: number | null,
  quotes: { direct: number | null; usdtCard: number | null; usdtSbp: number | null },
): EffectiveSnapshot {
  const via = (rub: number | null): number | null =>
    zecUsdt !== null && rub !== null ? zecUsdt * rub : null;
  const routes: EffectiveRoute[] = [
    { id: "direct", label: "ZEC → карта (BestChange напрямую)", rate: quotes.direct },
    { id: "usdt-card", label: "ZEC → USDT (биржа) → карта", rate: via(quotes.usdtCard) },
    { id: "usdt-sbp", label: "ZEC → USDT (биржа) → СБП", rate: via(quotes.usdtSbp) },
  ];
  const withRate = routes.filter((r) => r.rate !== null) as EffectiveRoute[];
  const best = withRate.length ? withRate.reduce((a, b) => (a.rate! >= b.rate! ? a : b)) : null;
  return { ts, zecUsdt, routes, best, liquidity: null };
}
