import type { DatabaseSync } from "node:sqlite";
import { getSetting, setSetting } from "./store/repo.js";
import { tgSendMessage } from "./telegram.js";
import { buildRecommendation, type Recommendation } from "./analytics/recommendation.js";

export interface AlertState {
  verdict: string;
  ts: number;
}

/** Alert only on verdict CHANGE, at most once per cooldown. First-ever state alerts too. */
export function shouldAlert(last: AlertState | null, verdict: string, now: number, cooldownMs = 30 * 60_000): boolean {
  if (last === null) return true;
  if (last.verdict === verdict) return false;
  return now - last.ts >= cooldownMs;
}

const nf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

export function buildAlertText(rec: Recommendation): string {
  const { decision: d, effective: e } = rec;
  const icon = d.verdict === "sell_now" ? "🟢" : d.verdict === "sell_plan" ? "🟡" : d.verdict === "not_sell" ? "🔻" : "⚪";
  const lines = [
    `${icon} StockExchange: ${d.headline}`,
    `ZEC → RUB: ${e.best ? `${nf.format(e.best.rate!)} ₽` : "—"} · ${e.best?.label ?? "маршрут не определён"}`,
  ];
  if (d.percentile30 !== null) lines.push(`Перцентиль 30 дней: ${d.percentile30}%`);
  for (const r of d.reasons.slice(0, 4)) lines.push(`• ${r}`);
  return lines.join("\n");
}

export function resolveTelegram(db: DatabaseSync): { botToken: string; chatId: string; fromDb: boolean } {
  const botToken = getSetting(db, "tg_bot_token") ?? process.env.TELEGRAM_BOT_TOKEN ?? "";
  const chatId = getSetting(db, "tg_chat_id") ?? process.env.TELEGRAM_CHAT_ID ?? "";
  return { botToken, chatId, fromDb: getSetting(db, "tg_bot_token") !== null };
}

export function alertsEnabled(db: DatabaseSync): boolean {
  return getSetting(db, "alerts_enabled") !== "0";
}

function num(v: string | null): number | null {
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Кросс-целей: стреляем один раз при достижении, взводим обратно после
 * отката (гистерезис 2% для лимита, 1% для цели по прибыли). Чистая —
 * для тестов; отправка в runTargetAlerts.
 */
export function crossState(fired: boolean, rate: number, target: number, rearmRatio: number): { fire: boolean; fired: boolean } {
  if (!fired && rate >= target) return { fire: true, fired: true };
  if (fired && rate <= target * rearmRatio) return { fire: false, fired: false };
  return { fire: false, fired };
}

export async function runTargetAlerts(
  db: DatabaseSync,
  tg: { botToken: string; chatId: string },
  rate: number,
  log: (msg: string) => void,
): Promise<void> {
  const lim = num(getSetting(db, "limit.sellAbove"));
  if (lim !== null) {
    const st = crossState(getSetting(db, "limit.state") === "fired", rate, lim, 0.98);
    if (st.fire) {
      await tgSendMessage(tg.botToken, tg.chatId, `🎯 StockExchange: цель достигнута — вывод ${nf.format(lim)} ₽/ZEC (сейчас ${nf.format(rate)} ₽). Помни про резерв маршрута: выход объёма частями.`);
      log(`[alerts] limit fired at ${rate}`);
    }
    setSetting(db, "limit.state", st.fired ? "fired" : "");
  }
  const buy = num(getSetting(db, "position.buyRate"));
  const tp = num(getSetting(db, "position.tpPct"));
  if (buy !== null && tp !== null) {
    const target = buy * (1 + tp / 100);
    const st = crossState(getSetting(db, "position.tp_state") === "fired", rate, target, 0.99);
    if (st.fire) {
      const pct = ((rate - buy) / buy) * 100;
      await tgSendMessage(tg.botToken, tg.chatId, `💰 StockExchange: прибыль ≥ ${tp}% достигнута — сейчас +${pct.toFixed(1)}% (${nf.format(rate)} ₽/ZEC).`);
      log(`[alerts] take-profit fired at ${rate}`);
    }
    setSetting(db, "position.tp_state", st.fired ? "fired" : "");
  }
}

/** One alert cycle: compute recommendation, notify on verdict change. Returns true when a message was sent. */
export async function runAlertCycle(db: DatabaseSync, log: (msg: string) => void): Promise<boolean> {
  if (!alertsEnabled(db)) return false;
  const tg = resolveTelegram(db);
  if (!tg.botToken || !tg.chatId) return false;

  const rec = buildRecommendation(db);
  const rate = rec.effective.best?.rate ?? null;
  if (rate !== null) await runTargetAlerts(db, tg, rate, log);
  const now = Date.now();
  const last = readState(db);
  if (!shouldAlert(last, rec.decision.verdict, now)) return false;

  const res = await tgSendMessage(tg.botToken, tg.chatId, buildAlertText(rec));
  if (!res.ok) {
    log(`[alerts] telegram send failed: ${res.description ?? "unknown"}`);
    return false;
  }
  setSetting(db, "alert_last", JSON.stringify({ verdict: rec.decision.verdict, ts: now }));
  log(`[alerts] sent: ${rec.decision.verdict}`);
  return true;
}

function readState(db: DatabaseSync): AlertState | null {
  const raw = getSetting(db, "alert_last");
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as AlertState;
    return typeof p.verdict === "string" && typeof p.ts === "number" ? p : null;
  } catch {
    return null;
  }
}
