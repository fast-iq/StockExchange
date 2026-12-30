import type { RatePoint } from "./history.js";

export type Verdict = "sell_now" | "sell_plan" | "hold" | "not_sell";
export type Regime = "up" | "down" | "flat";

export interface DecisionInput {
  /** Current effective ZEC->RUB rate (best route). */
  current: number;
  /** Effective-rate history (best-of series), ASC. */
  series30: RatePoint[];
  /** Alt-season index now and 7 days ago. */
  seasonNow: number | null;
  season7dAgo: number | null;
  /** Previous verdict — enables hysteresis (anti-flapping). */
  prevVerdict?: Verdict | null;
  /** Best-route exit liquidity in ZEC-equivalent (reserve of the quote behind `current`). */
  bestLiquidityZec?: number | null;
}

export interface Decision {
  verdict: Verdict;
  headline: string;
  /** 0..100 percentile of `current` within series30, null when history is short. */
  percentile30: number | null;
  best30: number | null;
  best30Ts: number | null;
  /** % below the 30d best. */
  vsBest30: number | null;
  /** Urgency 0..4 (higher = sell sooner). */
  score: number;
  /** Daily trend of the RUB series (null when history is too short). */
  regime?: Regime | null;
  reasons: string[];
}

/** Percent of series values <= value (0..100). null when n < 20. */
export function percentileOf(series: RatePoint[], value: number): number | null {
  if (series.length < 20) return null;
  let le = 0;
  for (const p of series) if (p.rate <= value) le++;
  return Math.round((le / series.length) * 100);
}

export function pctChange(from: number | null, to: number | null): number | null {
  if (from === null || to === null || from === 0) return null;
  return ((to - from) / from) * 100;
}

const DAY = 86_400_000;

/** Rate at or before ts (series ASC). */
export function valueAt(series: RatePoint[], ts: number): number | null {
  for (let i = series.length - 1; i >= 0; i--) if (series[i]!.ts <= ts) return series[i]!.rate;
  return null;
}

/** Last value per UTC day, ASC (partial current day included). */
export function dailyCloses(series: RatePoint[]): number[] {
  const byDay = new Map<number, number>();
  for (const p of series) byDay.set(Math.floor(p.ts / DAY), p.rate); // ASC input -> last wins
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}

function ema(vals: number[], period: number): number {
  const k = 2 / (period + 1);
  let e = vals[0]!;
  for (let i = 1; i < vals.length; i++) e = vals[i]! * k + e * (1 - k);
  return e;
}

/** Stdev of daily log returns (percent-ish scale), null when too short. */
function dailySigma(closes: number[]): number | null {
  if (closes.length < 11) return null;
  const rets: number[] = [];
  for (let i = closes.length - 11; i < closes.length; i++) {
    const a = closes[i - 1]!;
    if (a > 0 && closes[i]! > 0) rets.push(Math.log(closes[i]! / a));
  }
  if (rets.length < 10) return null;
  const m = rets.reduce((a, b) => a + b, 0) / rets.length;
  const v = rets.reduce((a, b) => a + (b - m) * (b - m), 0) / (rets.length - 1);
  return Math.sqrt(v) * 100;
}

const HEADLINES: Record<Verdict, string> = {
  sell_now: "Продавать сейчас",
  sell_plan: "Готовим продажу — частями",
  hold: "Держим — ждём лучших курсов",
  not_sell: "Не продавать — выждём отскок",
};

const VERDICT_ORDER: Verdict[] = ["not_sell", "hold", "sell_plan", "sell_now"];

/** Band edges for urgency u: [not_sell|hold|sell_plan|sell_now]. */
const BANDS = { hold: 1.4, sell_plan: 2.55, sell_now: 3.3 } as const;
/** Minimum overshoot past a band edge to switch verdict away from prev (hysteresis). */
const HYST = 0.15;

function bandOf(u: number): Verdict {
  return u >= BANDS.sell_now ? "sell_now" : u >= BANDS.sell_plan ? "sell_plan" : u >= BANDS.hold ? "hold" : "not_sell";
}

/**
 * Verdict from urgency with hysteresis vs previous verdict: an adjacent
 * band switch requires crossing the band edge by HYST; multi-band jumps
 * switch immediately. Returns held=true when prev was kept.
 */
export function applyHysteresis(u: number, prev: Verdict | null | undefined): { verdict: Verdict; held: boolean } {
  const verdict = bandOf(u);
  if (!prev || prev === verdict) return { verdict, held: false };
  const pi = VERDICT_ORDER.indexOf(prev);
  const ni = VERDICT_ORDER.indexOf(verdict);
  if (Math.abs(pi - ni) !== 1) return { verdict, held: false };
  // Boundary between the two adjacent bands == lower edge of the higher one.
  const edge = BANDS[VERDICT_ORDER[Math.max(pi, ni)] as "hold" | "sell_plan" | "sell_now"]!;
  const crossed = ni > pi ? u >= edge + HYST : u <= edge - HYST;
  return crossed ? { verdict, held: false } : { verdict: prev, held: true };
}

/**
 * Decision engine v2 (ТЗ §7.3): urgency 0..4 из четырёх объяснимых
 * компонентов — позиция в 30-дневном диапазоне, ДНЕВНОЙ ТРЕНД самой
 * RUB-серии (EMA7/21, порог в единицах суточной волатильности),
 * волатильно-нормированный суточный импульс (z) и сезонный индекс.
 * Все признаки считаются по сквозному RUB-курсу (домен решения),
 * а не по долларовым свечам. Гистерезис гасит дёрганье вердикта.
 */
export function decide(input: DecisionInput): Decision {
  const { current, series30, seasonNow, season7dAgo, prevVerdict } = input;
  const reasons: string[] = [];

  const percentile30 = percentileOf(series30, current);
  let best30: number | null = null;
  let best30Ts: number | null = null;
  let vsBest30: number | null = null;
  for (const p of series30) if (best30 === null || p.rate > best30) { best30 = p.rate; best30Ts = p.ts; }
  if (best30 !== null && best30 > 0) vsBest30 = ((current - best30) / best30) * 100;

  // Short history: no fake signals — neutral hold while data accumulates.
  const now = series30.length ? series30[series30.length - 1]!.ts : Date.now();
  const closes = dailyCloses(series30);
  const sigma = dailySigma(closes);
  if (percentile30 === null || sigma === null) {
    reasons.push("История курса ещё короткая — накапливаем данные (перцентиль и тренд появятся через несколько дней).");
    return { verdict: "hold", headline: HEADLINES.hold, percentile30, best30, best30Ts, vsBest30, score: 2, regime: null, reasons };
  }

  let u = 2; // нейтральная база

  // 1) Позиция в 30-дневном диапазоне (вес умеренный — один перцентиль
  //    в нисходящем рынке ловит «якорную» ловушку).
  if (percentile30 >= 85) { u += 1.2; reasons.push(`Курс у вершины месяца: выше ${percentile30}% значений за 30 дней.`); }
  else if (percentile30 >= 60) { u += 0.6; reasons.push(`Курс высокий: выше ${percentile30}% значений за 30 дней.`); }
  else if (percentile30 <= 15) { u -= 1.0; reasons.push(`Курс на дне диапазона — ниже ${100 - percentile30}% значений за 30 дней.`); }
  else if (percentile30 <= 30) { u -= 0.5; reasons.push(`Курс ниже середины (перцентиль ${percentile30}%).`); }
  else reasons.push(`Курс в середине диапазона (перцентиль ${percentile30}% за 30 дней).`);

  // 2) Трендовый режим: EMA7/EMA21 по дневным закрытиям RUB-серии,
  //    мёртвая зона ±0.35σ (σ — суточная волатильность последних 11 дней).
  const eF = ema(closes, 7);
  const eS = ema(closes, 21);
  const gap = ((eF - eS) / eS) * 100; // %
  let regime: Regime = "flat";
  if (gap > 0.35 * sigma) regime = "up";
  else if (gap < -0.35 * sigma) regime = "down";
  if (regime === "down") {
    u += 1.6;
    reasons.push("Тренда на восстановление нет — ожидание «вершины» рискованно, выходить лучше частями.");
  } else if (regime === "up") {
    u -= 0.9;
    reasons.push("Быстрый контур выше медленного — тренд вверх, прибыли лучше держать.");
  }

  // 3) Суточный импульс, нормированный на σ (z), вместо фиксированных ±4%.
  const chg24 = pctChange(valueAt(series30, now - DAY), current);
  if (chg24 !== null) {
    const z = chg24 / sigma;
    if (z <= -2 && percentile30 <= 30) {
      u -= 1.8;
      reasons.push(`Обвал в нижней зоне (−${chg24.toFixed(1)}% за сутки, z=${z.toFixed(1)}) — продавать в капитуляцию невыгодно, дождёмся технического отскока.`);
    } else if (z <= -1.5 && percentile30 >= 60) {
      u += 0.8;
      reasons.push(`Сильное снижение с высоких уровней (${chg24.toFixed(1)}% за сутки) — фиксируй, пока уровень позволяет.`);
    } else if (z >= 1.5) {
      u += 0.6;
      reasons.push(`Всплеск +${chg24.toFixed(1)}% за сутки (z=+${z.toFixed(1)}) — удобный момент для фиксации.`);
    }
  }

  // 4) Разогретая неделя на фоне вершины — классический момент фиксации.
  const chg7d = pctChange(valueAt(series30, now - 7 * DAY), current);
  if (chg7d !== null && chg7d >= 15 && percentile30 >= 70) {
    u += 0.5;
    reasons.push(`Неделя разогрета (+${chg7d.toFixed(0)}%) у вершины диапазона — исторично лучше фиксировать.`);
  }

  // 5) Сезонный индекс — малый вес (ликвидность выхода).
  if (seasonNow !== null) {
    const d = season7dAgo !== null ? seasonNow - season7dAgo : null;
    const trend = d !== null ? ` (${d >= 0 ? "+" : ""}${d} за неделю)` : "";
    if (seasonNow >= 75) { u += 0.3; reasons.push(`Индекс альтсезона ${seasonNow}${trend} — рынок в фазе силы, ликвидность для выхода хорошая.`); }
    else if (seasonNow <= 25) { u -= 0.3; reasons.push(`Индекс альтсезона ${seasonNow}${trend} — фаза страха, спреды и курс на выходе плохие.`); }
    else reasons.push(`Индекс альтсезона ${seasonNow}${trend} — нейтральная фаза.`);
  }

  // 6) Ликвидность лучшего маршрута: курс есть, а выводить некому — сигнал тускнеет.
  const liq = input.bestLiquidityZec ?? null;
  if (liq !== null) {
    if (liq < 2) {
      u -= 1.0;
      reasons.push(`Резерв лучшего маршрута ~${liq.toFixed(1)} ZEC — объём по этому курсу целиком не выйдет, сигнал ослаблен.`);
    } else if (liq < 10) {
      u -= 0.4;
      reasons.push(`Резерв на маршруте выхода скромен (~${liq.toFixed(0)} ZEC) — планируй выход частями.`);
    }
  }

  u = Math.min(4, Math.max(0, u));
  const { verdict, held } = applyHysteresis(u, prevVerdict);
  if (held) reasons.push("Вердикт оставлен прежним: сигнал у границы, но не убедителен (гистерезис против дёрганья).");

  return { verdict, headline: HEADLINES[verdict], percentile30, best30, best30Ts, vsBest30, score: Math.round(u * 100) / 100, regime, reasons };
}
