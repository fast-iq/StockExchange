import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { pruneRetention, runBackup, runMaintenance } from "../src/analytics/maintenance.js";

const DAY = 86_400_000;
const dirs: string[] = [];

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE candles (symbol TEXT, tf TEXT, ts INTEGER, open REAL, high REAL, low REAL, close REAL, volume REAL, PRIMARY KEY (symbol, tf, ts));
           CREATE TABLE bc_rates (page TEXT, changer TEXT, ts INTEGER, rate REAL, from_min REAL, from_max REAL, reserve REAL, reviews INTEGER, has_claim INTEGER DEFAULT 0, url TEXT DEFAULT '');`);
  return db;
}

function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "sx-backup-"));
  dirs.push(d);
  return d;
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("maintenance", () => {
  it("backs up daily, verifies, skips second run of the same day", () => {
    const db = freshDb();
    db.prepare(`INSERT INTO candles VALUES ('ZEC-USDT','1m',?,?,?,?,?,?)`).run(1, 1, 2, 0.5, 2, 10);
    const dir = tmp();
    const now = Date.parse("2026-12-23T05:00:00Z");
    const p1 = runBackup(db, dir, 14, now);
    expect(p1).toBe(join(dir, "stockexchange-2026-12-23.sqlite"));
    const p2 = runBackup(db, dir, 14, now + 3600_000);
    expect(p2).toBeNull();
    // backup is readable and complete
    const probe = new DatabaseSync(p1!, { readOnly: true });
    expect((probe.prepare("SELECT count(*) AS c FROM candles").get() as { c: number }).c).toBe(1);
    probe.close();
  });

  it("prunes old backups by keepDays", () => {
    const db = freshDb();
    const dir = tmp();
    writeFileSync(join(dir, "stockexchange-2026-12-01.sqlite"), "x"); // 22d old, keep=14 -> gone
    writeFileSync(join(dir, "stockexchange-2026-12-18.sqlite"), "x"); // 5d old -> stays
    const now = Date.parse("2026-12-23T05:00:00Z");
    runBackup(db, dir, 14, now);
    const files = readdirSync(dir).sort();
    expect(files).toContain("stockexchange-2026-12-18.sqlite");
    expect(files).not.toContain("stockexchange-2026-12-01.sqlite");
  });

  it("trims high-volume series, keeps low-volume", () => {
    const db = freshDb();
    const now = Date.parse("2026-12-23T05:00:00Z");
    const ins = db.prepare(`INSERT INTO candles VALUES ('ZEC-USDT',?,?,1,2,0.5,2,10)`);
    ins.run("1m", now - 46 * DAY);
    ins.run("1m", now - 10 * DAY);
    ins.run("1D", now - 700 * DAY);
    ins.run("1H", now - 401 * DAY);
    db.prepare(`INSERT INTO bc_rates (page,changer,ts,rate) VALUES ('zec-card','X',?,700)`).run(now - 401 * DAY);
    const r = pruneRetention(db, now);
    expect(r.deleted["candles:1m"]).toBe(1);
    expect(r.deleted["candles:1H"]).toBe(1);
    expect(r.deleted["bc_rates"]).toBe(1);
    const left = db.prepare("SELECT tf, count(*) c FROM candles GROUP BY tf").all() as { tf: string; c: number }[];
    expect(left.find((x) => x.tf === "1D")?.c).toBe(1); // 1D untouched
    expect(left.find((x) => x.tf === "1m")?.c).toBe(1);
  });

  it("runMaintenance combines both", () => {
    const db = freshDb();
    const dir = tmp();
    const now = Date.parse("2026-12-23T05:00:00Z");
    db.prepare(`INSERT INTO candles VALUES ('ZEC-USDT','1m',?,1,2,0.5,2,10)`).run(now - 46 * DAY);
    const rep = runMaintenance(db, dir, 14, now);
    expect(rep.backup).toContain("stockexchange-2026-12-23.sqlite");
    expect(rep.retention.deleted["candles:1m"]).toBe(1);
    expect(rep.vacuumed).toBe(true);
  });
});
