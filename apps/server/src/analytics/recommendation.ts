import type { DatabaseSync } from "node:sqlite";
import { OKX_SYMBOL } from "../collectors/okx.js";
import { GATE_SYMBOL, medianClose } from "../collectors/gate.js";
import { getCandles, getLatestBcPage, getLatestClose, getSeason, getSetting, setSetting } from "../store/repo.js";
import { computeEffective, type EffectiveSnapshot } from "./effective.js";
import { buildRateHistory, mergeBest, type RatePoint } from "./history.js";
import { dailyCloses, decide, type Decision, type DecisionInput, type Verdict } from "./decision.js";
import { recordDailyRate, recordVerdict } from "./journal.js";
import type { BcPage, BcRate } from "../collectors/bestchange.js";

export interface Recommendation {
  decision: Decision;
  effective: EffectiveSnapshot;
  spark: RatePoint[];
}

const DAY = 86_400_000;

const TF_MS: Record<"1m" | "5m" | "1H" | "4H" | "1D", number> = { "1m": 60_000, "5m": 300_000, "1H": 3_600_000, "4H": 14_400_000, "1D": 86_400_000 };

export function effectiveSnapshot(db: DatabaseSync): EffectiveSnapshot {
  const now = Date.now();
  // ZEC-USD: медиана закрытий по свежим источникам (OKX + Gate) на самом
  // мелком ТФ, где есть актуальные строки — страховка от глитча одного источника.
  let zecUsdt: number | null = null;
  for (const tf of ["1m", "5m", "1H", "4H", "1D"] as const) {
    const closes = [OKX_SYMBOL, GATE_SYMBOL]
      .map((s) => getLatestClose(db, s, tf))
      .filter((c): c is NonNullable<typeof c> => c != null && c.ts >= now - TF_MS[tf] * 6);
    if (closes.length > 0) {
      zecUsdt = medianClose(closes.map((c) => c.close));
      break;
    }
  }
  const bestOf = (page: BcPage): BcRate | null => getLatestBcPage(db, page)[0] ?? null;
  const direct = bestOf("zec-card");
  const usdtCard = bestOf("usdt-trc20-card");
  const usdtSbp = bestOf("usdt-trc20-sbp");
  const snap = computeEffective(now, zecUsdt, {
    direct: direct?.rate ?? null,
    usdtCard: usdtCard?.rate ?? null,
    usdtSbp: usdtSbp?.rate ?? null,
  });
  // Резерв менялы, дающей лучший курс, в эквиваленте ZEC.
  let liquidity: EffectiveSnapshot["liquidity"] = null;
  if (snap.best && zecUsdt !== null && zecUsdt > 0) {
    const row = snap.best.id === "direct" ? direct : snap.best.id === "usdt-card" ? usdtCard : usdtSbp;
    if (row && row.reserve !== null && Number.isFinite(row.reserve)) {
      const zec = snap.best.id === "direct" ? row.reserve : row.reserve / zecUsdt;
      liquidity = { reserveZec: Math.round(zec * 10) / 10 };
    }
  }
  return { ...snap, liquidity };
}

const PREV_KEY = "decisi…**dict";

/**
 * Bootstrap ранних точек RUB-ряда: пока снимков BestChange накопилось
 * меньше minDays дневных закрытий, prepend синтетических точек
 * OKX-дневная свеча × текущий USDT→RUB. За месяц рублёвый множитель
 * уходит на единицы процентов — для перцентиля/тренда/z это допустимо,
 * зато движок не слепнет первые ~10 дней (решение остаётся в RUB-домене).
 */
export function bootstrapSpark(spark: RatePoint[], candles1D: Array<{ ts: number; close: number }>, rub: number, minDays = 11): RatePoint[] {
  if (dailyCloses(spark).length >= minDays) return spark;
  const firstReal = spark.length ? spark[0]!.ts : Date.now() + 1;
  const pre: RatePoint[] = candles1D.filter((c) => c.ts < firstReal).map((c) => ({ ts: c.ts, rate: c.close * rub }));
  return pre.length ? [...pre, ...spark] : spark;
}

/**
 * Recommendation v2: все признаки решения (перцентиль, тренд, импульс)
 * считаются по сквозной RUB-серии; прошлый вердикт сохраняется в settings
 * для гистерезиса (анти-флиппинг алертов и UI).
 */
export function buildRecommendation(db: DatabaseSync): Recommendation {
  const hist = buildRateHistory(db, OKX_SYMBOL, 30);
  const sparkReal = mergeBest(hist.zecViaUsdt, hist.zecDirect);

  let spark = sparkReal;
  let bootDays = 0;
  const rub = hist.usdtRub.at(-1)?.rate ?? null;
  if (rub !== null && dailyCloses(sparkReal).length < 11) {
    const c1d = getCandles(db, OKX_SYMBOL, "1D", Date.now() - 33 * DAY, Date.now());
    const booted = bootstrapSpark(sparkReal, c1d, rub);
    if (booted !== sparkReal) {
      const firstReal = sparkReal.length ? sparkReal[0]!.ts : Date.now();
      bootDays = Math.round((firstReal - booted[0]!.ts) / DAY);
      spark = booted;
    }
  }
  // Окно метрик строго 30 дней (percentile30/best30 называются ими же):
  // bootstrap выше мог добавить до ~33 дней — обрезаем хвост за 30-м днём.
  const lastTs = spark.at(-1)?.ts ?? 0;
  spark = spark.filter((p) => p.ts >= lastTs - 30 * DAY);

  const effective = effectiveSnapshot(db);
  const current = effective.best?.rate ?? effective.zecUsdt ?? 0;

  const season = getSeason(db, new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10));
  const prev = getSetting(db, PREV_KEY) as Verdict | null;
  const input: DecisionInput = {
    current,
    series30: spark,
    seasonNow: season.at(-1)?.score ?? null,
    season7dAgo: season.at(-8)?.score ?? season[0]?.score ?? null,
    prevVerdict: prev ?? null,
    bestLiquidityZec: effective.liquidity?.reserveZec ?? null,
  };
  const decision = decide(input);
  if (bootDays > 0) decision.reasons.push(`Первые ~${bootDays} дн. ряда — приближённые точки (свечи OKX × текущий USDT→₽): погрешность на дрейф курса рубля.`);
  if (decision.verdict !== prev) setSetting(db, PREV_KEY, decision.verdict);
  try {
    recordVerdict(db, { decision, effective, spark });
    recordDailyRate(db, { decision, effective, spark });
  } catch {
    /* журнал не должен ронять рекомендацию */
  }
  return { decision, effective, spark };
}
