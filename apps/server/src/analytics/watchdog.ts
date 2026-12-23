import type { DatabaseSync } from "node:sqlite";
import type { Config } from "../config.js";
import { getSetting, getStatuses, setSetting } from "../store/repo.js";
import { resolveTelegram } from "../alerts.js";
import { tgSendMessage } from "../telegram.js";

export interface WatchdogThreshold {
  /** collector_status.name checked */
  name: string;
  label: string;
  maxSilenceMs: number;
}

/** A collector is stale when it has no successful run within maxSilenceMs. */
export function watchdogThresholds(poll: Config["poll"]): WatchdogThreshold[] {
  return [
    { name: "okx-1m", label: "OKX 1m", maxSilenceMs: 15 * 60_000 },
    { name: "okx-1h1d", label: "OKX 1H/4H/1D", maxSilenceMs: 2 * poll.okx1h1dMs + 15 * 60_000 },
    { name: "bestchange", label: "BestChange", maxSilenceMs: 3 * poll.bestchangeMs + 20 * 60_000 },
    { name: "season", label: "Сезон", maxSilenceMs: poll.seasonMs + 12 * 60 * 60_000 },
  ];
}

export interface WatchdogEntryState {
  stale: boolean;
  /** ts of the last "stale" notification, for repeat reminders */
  alertTs: number;
}
export type WatchdogState = Record<string, WatchdogEntryState>;

export interface WatchdogEvent {
  kind: "stale" | "recovered";
  name: string;
  label: string;
  silenceMin: number | null;
}

const REMIND_MS = 6 * 60 * 60_000;
const BOOT_TS = Date.now();

export interface StatusRow {
  name: string;
  last_ok_ts: number | null;
  last_error: string | null;
}

/**
 * Pure state machine. Collectors absent from the table entirely (brand-new DB,
 * bootstrap still running) are skipped until their first attempt registers.
 */
export function evaluateWatchdog(
  statuses: StatusRow[],
  thresholds: WatchdogThreshold[],
  state: WatchdogState,
  now: number,
  firstRun: boolean,
  bootTs: number,
): { events: WatchdogEvent[]; state: WatchdogState } {
  const byName = new Map(statuses.map((s) => [s.name, s]));
  const events: WatchdogEvent[] = [];
  const next: WatchdogState = { ...state };
  for (const th of thresholds) {
    const row = byName.get(th.name);
    if (!row && firstRun) continue; // never observed yet: give bootstrap a chance
    const lastOk = row?.last_ok_ts ?? null;
    // Never succeeded since boot (only errors): measure silence from boot, doubled grace.
    const limit = lastOk === null ? th.maxSilenceMs * 2 : th.maxSilenceMs;
    const silence = now - (lastOk ?? bootTs);
    const stale = silence > limit;
    const prev = next[th.name];
    if (stale && !prev?.stale) {
      events.push({ kind: "stale", name: th.name, label: th.label, silenceMin: Math.round(silence / 60_000) });
      next[th.name] = { stale: true, alertTs: now };
    } else if (stale && prev?.stale && now - prev.alertTs >= REMIND_MS) {
      events.push({ kind: "stale", name: th.name, label: th.label, silenceMin: Math.round(silence / 60_000) });
      next[th.name] = { ...prev, alertTs: now };
    } else if (!stale && prev?.stale) {
      events.push({ kind: "recovered", name: th.name, label: th.label, silenceMin: null });
      next[th.name] = { stale: false, alertTs: 0 };
    } else if (prev === undefined) {
      next[th.name] = { stale: false, alertTs: 0 };
    }
  }
  return { events, state: next };
}

const nf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

export function buildWatchdogText(events: WatchdogEvent[]): string {
  const lines = ["StockExchange — контроль коллекторов:"];
  for (const e of events) {
    if (e.kind === "stale") {
      lines.push(`⚠ ${e.label}: нет данных${e.silenceMin !== null ? ` ${nf.format(e.silenceMin)} мин` : " (только ошибки)"}`);
    } else {
      lines.push(`✅ ${e.label}: снова в норме`);
    }
  }
  return lines.join("\n");
}

export function watchdogEnabled(db: DatabaseSync): boolean {
  return getSetting(db, "watchdog.enabled") !== "0";
}

const STATE_KEY = "watchdog.sta…ate";

/** IO wrapper: evaluate + notify. Safe to call on a fixed interval. */
export async function runWatchdog(
  db: DatabaseSync,
  poll: Config["poll"],
  log: (msg: string) => void = console.log,
): Promise<WatchdogEvent[]> {
  if (!watchdogEnabled(db)) return [];
  const raw = getSetting(db, STATE_KEY);
  let state: WatchdogState = {};
  let firstRun = false;
  try {
    state = raw ? (JSON.parse(raw) as WatchdogState) : {};
  } catch {
    state = {};
  }
  if (!raw) firstRun = true;
  const now = Date.now();
  const { events, state: next } = evaluateWatchdog(getStatuses(db), watchdogThresholds(poll), state, now, firstRun, BOOT_TS);
  setSetting(db, STATE_KEY, JSON.stringify(next));
  if (events.length > 0) {
    const { botToken, chatId } = resolveTelegram(db);
    let sent = false;
    if (botToken && chatId) {
      const r = await tgSendMessage(botToken, chatId, buildWatchdogText(events));
      sent = r.ok;
    }
    log(`[watchdog] ${events.map((e) => `${e.kind}:${e.name}`).join(",")} tg=${sent ? "sent" : "skipped"}`);
  }
  return events;
}
