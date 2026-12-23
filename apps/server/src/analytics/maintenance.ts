import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

const DAY = 86_400_000;

/** Snapshot the DB into dir/stockexchange-YYYY-MM-DD.sqlite (once/day) via VACUUM INTO,
 *  verify with quick_check, drop backups older than keepDays. Returns the backup path. */
export function runBackup(db: DatabaseSync, dir: string, keepDays = 14, now = Date.now()): string | null {
  mkdirSync(dir, { recursive: true });
  const day = new Date(now).toISOString().slice(0, 10);
  const target = join(dir, `stockexchange-${day}.sqlite`);
  if (existsSync(target)) return null; // daily already done
  const tmp = `${target}.tmp`;
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const probe = new DatabaseSync(tmp, { readOnly: true });
  try {
    const row = probe.prepare("PRAGMA quick_check").get() as { quick_check?: string } | undefined;
    if (row?.quick_check !== "ok") throw new Error(`quick_check: ${JSON.stringify(row)}`);
  } finally {
    probe.close();
  }
  renameSync(tmp, target);
  const cutoff = now - keepDays * DAY;
  let removed = 0;
  for (const f of readdirSync(dir)) {
    const m = /^stockexchange-(\d{4}-\d{2}-\d{2})\.sqlite$/.exec(f);
    if (!m) continue;
    if (Date.parse(m[1]!) < cutoff) {
      rmSync(join(dir, f));
      removed++;
    }
  }
  if (removed > 0) console.log(`[maintenance] removed ${removed} old backup(s)`);
  return target;
}

export interface RetentionResult {
  deleted: Record<string, number>;
}

/** Trim high-volume series so the DB stays small. Low-volume series (1D/4H/season) are kept. */
export function pruneRetention(
  db: DatabaseSync,
  now = Date.now(),
  limits: { candles1mDays?: number; candles5mDays?: number; candles1hDays?: number; bcDays?: number } = {},
): RetentionResult {
  const l1m = now - (limits.candles1mDays ?? 45) * DAY;
  const l5m = now - (limits.candles5mDays ?? 180) * DAY;
  const l1h = now - (limits.candles1hDays ?? 400) * DAY;
  const lbc = now - (limits.bcDays ?? 400) * DAY;
  const deleted: Record<string, number> = {};
  const run = (label: string, sql: string, ...args: unknown[]) => {
    const r = db.prepare(sql).run(...(args as never[])) as { changes?: number };
    deleted[label] = Number(r.changes ?? 0);
  };
  run("candles:1m", `DELETE FROM candles WHERE tf = '1m' AND ts < ?`, l1m);
  run("candles:5m", `DELETE FROM candles WHERE tf = '5m' AND ts < ?`, l5m);
  run("candles:1H", `DELETE FROM candles WHERE tf = '1H' AND ts < ?`, l1h);
  run("bc_rates", `DELETE FROM bc_rates WHERE ts < ?`, lbc);
  deleted["vacuum"] = 0; // informational
  return { deleted };
}

export interface MaintenanceReport {
  backup: string | null;
  retention: RetentionResult;
  vacuumed: boolean;
}

/** Daily job: snapshot backup, trim old series, reclaim space if anything was trimmed. */
export function runMaintenance(db: DatabaseSync, dir: string, keepDays = 14, now = Date.now()): MaintenanceReport {
  const backup = runBackup(db, dir, keepDays, now);
  const retention = pruneRetention(db, now);
  const trimmed = Object.entries(retention.deleted).some(([k, v]) => k !== "vacuum" && v > 0);
  let vacuumed = false;
  if (trimmed) {
    db.exec("VACUUM");
    vacuumed = true;
  }
  return { backup, retention, vacuumed };
}
