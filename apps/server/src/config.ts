import { readFileSync } from "node:fs";
import { dirname } from "node:path";

export interface Config {
  port: number;
  host: string;
  dbPath: string;
  adminToken: string;
  poll: {
    okx1mMs: number;
    okx1h1dMs: number;
    bestchangeMs: number;
    seasonMs: number;
  };
  backup: {
    dir: string;
    keepDays: number;
    enabled: boolean;
  };
}

/**
 * adminToken resolution: ADMIN_TOKEN literal, or ADMIN_TOKEN_FILE (first
 * line of the file) — preferable when secrets come from mounted secrets.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  let adminToken = env.ADMIN_TOKEN ?? "";
  if (!adminToken && env.ADMIN_TOKEN_FILE) {
    adminToken = readFileSync(env.ADMIN_TOKEN_FILE, "utf8").split("\n")[0]!.trim();
  }
  const dbPath = env.DB_PATH ?? "./data/stockexchange.sqlite";
  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? "0.0.0.0",
    dbPath,
    adminToken,
    poll: {
      okx1mMs: 60_000,
      okx1h1dMs: 10 * 60_000,
      bestchangeMs: 10 * 60_000,
      seasonMs: 6 * 60 * 60_000,
    },
    backup: {
      dir: env.BACKUP_DIR ?? `${dirname(dbPath)}/backups`,
      keepDays: Number(env.BACKUP_KEEP_DAYS ?? 14),
      enabled: env.BACKUP_ENABLED !== "0",
    },
  };
}
