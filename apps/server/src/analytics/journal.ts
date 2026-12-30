import type { DatabaseSync } from "node:sqlite";
import { getLastVerdict, getRateDaily, getVerdicts, insertVerdict, upsertRateDaily, type VerdictRow } from "../store/repo.js";
import type { Recommendation } from "./recommendation.js";

const DAY = 86_400_000;
const HEARTBEAT_MS = 6 * 3600_000;

const dayOf = (ts: number): string => new Date(ts).toISOString().slice(0, 10);

/**
 * Журнал вердиктов: пишем при смене вердикта/urgency и не реже heartbeat'а.
 * Дешёвый SELECT на каждый buildRecommendation, так что вызов из него безопасен.
 */
export function recordVerdict(db: DatabaseSync, rec: Recommendation, now = Date.now()): boolean {
  const d = rec.decision;
  const last = getLastVerdict(db);
  const changed = !last || last.verdict !== d.verdict || (last.score ?? 0) !== d.score;
  const stale = !last || now - last.ts >= HEARTBEAT_MS;
  if (!changed && !stale) return false;
  insertVerdict(db, {
    ts: now,
    verdict: d.verdict,
    score: d.score,
    regime: d.regime ?? null,
    percentile30: d.percentile30,
    best30: d.best30,
    vsBest30: d.vsBest30,
    rate: rec.effective.best?.rate ?? rec.effective.zecUsdt ?? null,
    reasons: JSON.stringify(d.reasons),
  });
  return true;
}

/** Текущий эффективный курс как дневное закрытие RUB-ряда (последний снимок дня побеждает). */
export function recordDailyRate(db: DatabaseSync, rec: Recommendation, now = Date.now()): void {
  const rate = rec.effective.best?.rate ?? null;
  if (rate !== null) upsertRateDaily(db, dayOf(now), rate);
}

export interface VerdictEvaluation {
  ts: number;
  verdict: string;
  rate: number | null;
  outcomePct: number | null;
  correct: boolean | null;
}

export interface VerdictSummaryRow {
  verdict: string;
  evaluated: number;
  correct: number;
  avgOutcomePct: number | null;
}

/**
 * Самооценка движка: для каждого вердикта с известным курсом — исход через 7 дней
 * по rate_daily. «Продающие» вердикты правы, если через 7 дней курс ниже;
 * not_sell — если выше; hold в статистику не идёт (ожидания нет).
 */
export function evaluateVerdicts(db: DatabaseSync, days = 90, horizonDays = 7, now = Date.now()): { rows: VerdictEvaluation[]; summary: VerdictSummaryRow[] } {
  const rows = getVerdicts(db, now - days * DAY);
  const fromDay = rows.length ? dayOf(rows[0]!.ts) : dayOf(now - days * DAY);
  const daily = new Map(getRateDaily(db, fromDay, dayOf(now)).map((r) => [r.day, r.rate]));
  const out: VerdictEvaluation[] = rows.map((v: VerdictRow) => {
    if (v.rate === null) return { ts: v.ts, verdict: v.verdict, rate: null, outcomePct: null, correct: null };
    const future = daily.get(dayOf(v.ts + horizonDays * DAY));
    if (future === undefined) return { ts: v.ts, verdict: v.verdict, rate: v.rate, outcomePct: null, correct: null };
    const outcomePct = ((future - v.rate) / v.rate) * 100;
    const sell = v.verdict === "sell_now" || v.verdict === "sell_plan";
    const correct = v.verdict === "hold" ? null : sell ? outcomePct < 0 : outcomePct > 0;
    return { ts: v.ts, verdict: v.verdict, rate: v.rate, outcomePct: Number(outcomePct.toFixed(2)), correct };
  });
  const byVerdict = new Map<string, VerdictEvaluation[]>();
  for (const r of out) {
    const arr = byVerdict.get(r.verdict) ?? [];
    arr.push(r);
    byVerdict.set(r.verdict, arr);
  }
  const summary: VerdictSummaryRow[] = [...byVerdict.entries()].map(([verdict, arr]) => {
    const ev = arr.filter((r) => r.correct !== null);
    const outcomes = ev.map((r) => r.outcomePct!);
    return {
      verdict,
      evaluated: ev.length,
      correct: ev.filter((r) => r.correct).length,
      avgOutcomePct: outcomes.length ? Number((outcomes.reduce((a, b) => a + b, 0) / outcomes.length).toFixed(1)) : null,
    };
  });
  return { rows: out, summary };
}
