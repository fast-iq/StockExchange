import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS candles (
  symbol TEXT NOT NULL,
  tf TEXT NOT NULL,
  ts INTEGER NOT NULL,
  open REAL NOT NULL,
  high REAL NOT NULL,
  low REAL NOT NULL,
  close REAL NOT NULL,
  volume REAL NOT NULL,
  PRIMARY KEY (symbol, tf, ts)
);

CREATE TABLE IF NOT EXISTS bc_rates (
  page TEXT NOT NULL,
  changer TEXT NOT NULL,
  ts INTEGER NOT NULL,
  rate REAL NOT NULL,
  from_min REAL,
  from_max REAL,
  reserve REAL,
  reviews INTEGER,
  has_claim INTEGER NOT NULL DEFAULT 0,
  url TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_bc_page_ts ON bc_rates (page, ts DESC);

CREATE TABLE IF NOT EXISTS season (
  day TEXT PRIMARY KEY,
  score INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS collector_status (
  name TEXT PRIMARY KEY,
  last_ok_ts INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS verdicts (
  ts INTEGER PRIMARY KEY,
  verdict TEXT NOT NULL,
  score REAL,
  regime TEXT,
  percentile30 INTEGER,
  best30 REAL,
  vsBest30 REAL,
  rate REAL,
  reasons TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_daily (
  day TEXT PRIMARY KEY,
  rate REAL NOT NULL
);
`;

export function openDb(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);
  try {
    db.exec("ALTER TABLE bc_rates ADD COLUMN url TEXT NOT NULL DEFAULT ''");
  } catch {
    /* column already present */
  }
  // v0.11.1: watchdog state was briefly stored under a key corrupted by a stray U+2026
  db.exec("UPDATE settings SET key = 'watchdog.state' WHERE key = 'watchdog.sta\u2026ate'");
  return db;
}
