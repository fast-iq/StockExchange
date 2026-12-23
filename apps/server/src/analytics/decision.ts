import type { RatePoint } from "./history.js";

export type Verdict = "sell_now" | "sell_plan" | "hold" | "not_sell";

export interface DecisionInput {
  /** Current effective ZEC->RUB rate (best route). */
  current: number;
  /** Effective-rate history (best-of series), ASC. */
  series30: RatePoint[];
  /** % change of ZEC-USDT over ~last hour / 24h / 7d. */
  chg1h: number | null;
  chg24h: number | null;
  chg7d: number | null;
  /** Alt-season index now and 7 days ago. */
  seasonNow: number | null;
  season7dAgo: number | null;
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
  score: number;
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

const HEADLINES: Record<Verdict, string> = {
  sell_now: "Продавать сейчас",
  sell_plan: "Готовим продажу — частями",
  hold: "Держим — ждём лучших курсов",
  not_sell: "Не продавать — курс низкий",
};

export function decide(input: DecisionInput): Decision {
  const { current, series30, chg1h, chg24h, chg7d, seasonNow, season7dAgo } = input;
  const reasons: string[] = [];
  let score = 0;

  const percentile30 = percentileOf(series30, current);
  let best30: number | null = null;
  let best30Ts: number | null = null;
  let vsBest30: number | null = null;
  if (series30.length >= 20) {
    for (const p of series30) if (best30 === null || p.rate > best30) { best30 = p.rate; best30Ts = p.ts; }
    if (best30 !== null && best30 > 0) vsBest30 = ((current - best30) / best30) * 100;
  }

  if (percentile30 === null) {
    reasons.push("История курса ещё короткая — накапливаем данные (нужно ~недель для точной оценки).");
  } else if (percentile30 >= 85) {
    score += 2;
    reasons.push(`Курс у вершины месяца: выше ${percentile30}% значений за 30 дней.`);
  } else if (percentile30 >= 60) {
    score += 1;
    reasons.push(`Курс высокий: выше ${percentile30}% значений за 30 дней.`);
  } else if (percentile30 <= 25) {
    score -= 2;
    reasons.push(`Курс низкий — ниже ${100 - percentile30}% значений за 30 дней. Продажа «в минус» невыгодна.`);
  } else {
    reasons.push(`Курс в середине диапазона (перцентиль ${percentile30}% за 30 дней).`);
  }

  if (chg24h !== null) {
    if (chg24h <= -4 && percentile30 !== null && percentile30 >= 50) {
      score += 2;
      reasons.push(`Сильное падение за сутки (${chg24h.toFixed(1)}%) с высоких уровней — зафиксируй, пока не уехало ниже.`);
    } else if (chg24h <= -4) {
      score -= 1;
      reasons.push(`Падение за сутки (${chg24h.toFixed(1)}%) с низких уровней — не время продавать.`);
    } else if (chg24h >= 5) {
      score += 1;
      reasons.push(`Импульс вверх за сутки (+${chg24h.toFixed(1)}%) — удобно зафиксировать прибыль.`);
    } else if (chg24h >= 1.5) {
      score += 0.5;
      reasons.push(`Рост за сутки +${chg24h.toFixed(1)}%.`);
    }
  }

  if (chg1h !== null && chg1h <= -2) {
    score += 0.5;
    reasons.push(`Быстрое внутридневное снижение (${chg1h.toFixed(1)}% за час) — если решился, не тяни.`);
  }

  if (chg7d !== null && chg7d >= 15) {
    score += 0.5;
    reasons.push(`Недельный рост +${chg7d.toFixed(0)}% — перегретый ход, исторично лучше фиксировать.`);
  }

  if (seasonNow !== null) {
    const d = season7dAgo !== null ? seasonNow - season7dAgo : null;
    reasons.push(
      `Индекс альтсезона ${seasonNow}` +
        (d !== null ? ` (${d >= 0 ? "+" : ""}${d} за неделю)` : "") +
        (seasonNow >= 75 ? " — рынок альтков в фазе силы." : seasonNow <= 25 ? " — рынок в фазе страха." : " — нейтральная фаза."),
    );
  }

  const verdict: Verdict = score >= 3 ? "sell_now" : score >= 1.5 ? "sell_plan" : score >= -0.5 ? "hold" : "not_sell";
  return { verdict, headline: HEADLINES[verdict], percentile30, best30, best30Ts, vsBest30, score, reasons };
}
