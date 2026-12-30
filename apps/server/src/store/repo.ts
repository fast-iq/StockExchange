import type { DatabaseSync } from "node:sqlite";
import type { Candle } from "../collectors/okx.js";
import type { BcRate } from "../collectors/bestchange.js";

export function upsertCandles(db: DatabaseSync, symbol: string, tf: string, rows: Candle[]): number {
  const stmt = db.prepare(
    `INSERT INTO candles (symbol, tf, ts, open, high, low, close, volume)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (symbol, tf, ts) DO UPDATE SET
       open = excluded.open, high = excluded.high, low = excluded.low,
       close = excluded.close, volume = excluded.volume`,
  );
  let n = 0;
  for (const r of rows) {
    stmt.run(symbol, tf, r.ts, r.open, r.high, r.low, r.close, r.volume);
    n++;
  }
  return n;
}

export function insertBcSnapshot(db: DatabaseSync, page: string, ts: number, rows: BcRate[]): number {
  const stmt = db.prepare(
    `INSERT INTO bc_rates (page, changer, ts, rate, from_min, from_max, reserve, reviews, has_claim, url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let n = 0;
  for (const r of rows) {
    stmt.run(page, r.changer, ts, r.rate, r.fromMin, r.fromMax, r.reserve, r.reviews, r.hasClaim ? 1 : 0, r.url);
    n++;
  }
  return n;
}

export function upsertSeason(db: DatabaseSync, entries: Array<{ day: string; score: number }>): number {
  const stmt = db.prepare("INSERT INTO season (day, score) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET score = excluded.score");
  let n = 0;
  for (const e of entries) {
    stmt.run(e.day, e.score);
    n++;
  }
  return n;
}

export function setCollectorStatus(db: DatabaseSync, name: string, ok: boolean, error?: string): void {
  db.prepare(
    `INSERT INTO collector_status (name, last_ok_ts, last_error) VALUES (?, ?, ?)
     ON CONFLICT (name) DO UPDATE SET last_ok_ts = excluded.last_ok_ts, last_error = excluded.last_error`,
  ).run(name, ok ? Date.now() : null, ok ? null : (error ?? "unknown").slice(0, 500));
}

export function getCandles(db: DatabaseSync, symbol: string, tf: string, fromTs: number, toTs: number): Candle[] {
  return db
    .prepare(
      `SELECT ts, open, high, low, close, volume FROM candles
       WHERE symbol = ? AND tf = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC`,
    )
    .all(symbol, tf, fromTs, toTs) as unknown as Candle[];
}

export function getLatestClose(db: DatabaseSync, symbol: string, tf: string): Candle | null {
  const row = db
    .prepare(`SELECT ts, open, high, low, close, volume FROM candles WHERE symbol = ? AND tf = ? ORDER BY ts DESC LIMIT 1`)
    .get(symbol, tf) as Candle | undefined;
  return row ?? null;
}

export interface BcRow extends BcRate {
  ts: number;
}

export function getLatestBcPage(db: DatabaseSync, page: string): BcRow[] {
  const latest = db.prepare(`SELECT MAX(ts) AS ts FROM bc_rates WHERE page = ?`).get(page) as { ts: number | null };
  if (latest.ts == null) return [];
  return db
    .prepare(
      `SELECT changer, ts, rate, from_min AS fromMin, from_max AS fromMax, reserve, reviews, has_claim AS hasClaim, url
       FROM bc_rates WHERE page = ? AND ts = ? ORDER BY rate DESC`,
    )
    .all(page, latest.ts) as unknown as BcRow[];
}

export function getSeason(db: DatabaseSync, sinceDay: string): Array<{ day: string; score: number }> {
  return db.prepare(`SELECT day, score FROM season WHERE day >= ? ORDER BY day ASC`).all(sinceDay) as unknown as Array<{
    day: string;
    score: number;
  }>;
}

export function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, Date.now());
}

export function getSetting(db: DatabaseSync, key: string): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export interface PageSnapshot {
  ts: number;
  best: number;
}

/** Per collection snapshot, the best (max) rate on a page — the tradeable quote. */
export function getBestRateSnapshots(db: DatabaseSync, page: string, fromTs: number): PageSnapshot[] {
  return db
    .prepare(
      `SELECT ts, MAX(rate) AS best FROM bc_rates WHERE page = ? AND ts >= ? GROUP BY ts ORDER BY ts ASC`,
    )
    .all(page, fromTs) as unknown as PageSnapshot[];
}

export function getStatuses(db: DatabaseSync): Array<{ name: string; last_ok_ts: number | null; last_error: string | null }> {
  return db.prepare(`SELECT name, last_ok_ts, last_error FROM collector_status ORDER BY name`).all() as unknown as Array<{
    name: string;
    last_ok_ts: number | null;
    last_error: string | null;
  }>;
}

export interface VerdictRow {
  ts: number;
  verdict: string;
  score: number | null;
  regime: string | null;
  percentile30: number | null;
  best30: number | null;
  vsBest30: number | null;
  rate: number | null;
  reasons: string;
}

/** Last journal row for dedupe (append only when verdict/score moved or heartbeat elapsed). */
export function getLastVerdict(db: DatabaseSync): VerdictRow | null {
  return (db.prepare(`SELECT * FROM verdicts ORDER BY ts DESC LIMIT 1`).all() as unknown as VerdictRow[])[0] ?? null;
}

export function insertVerdict(db: DatabaseSync, v: VerdictRow): void {
  db.prepare(
    `INSERT INTO verdicts (ts, verdict, score, regime, percentile30, best30, vsBest30, rate, reasons)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (ts) DO NOTHING`,
  ).run(v.ts, v.verdict, v.score, v.regime, v.percentile30, v.best30, v.vsBest30, v.rate, v.reasons);
}

export function getVerdicts(db: DatabaseSync, fromTs: number): VerdictRow[] {
  return db.prepare(`SELECT * FROM verdicts WHERE ts >= ? ORDER BY ts ASC`).all(fromTs) as unknown as VerdictRow[];
}

export function upsertRateDaily(db: DatabaseSync, day: string, rate: number): void {
  db.prepare(`INSERT INTO rate_daily (day, rate) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET rate = excluded.rate`).run(day, rate);
}

/** Daily closes for outcome evaluation (day range inclusive). */
export function getRateDaily(db: DatabaseSync, fromDay: string, toDay: string): Array<{ day: string; rate: number }> {
  return db.prepare(`SELECT day, rate FROM rate_daily WHERE day >= ? AND day <= ? ORDER BY day ASC`).all(fromDay, toDay) as unknown as Array<{ day: string; rate: number }>;
}
