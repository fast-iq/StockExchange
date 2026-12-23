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
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? "0.0.0.0",
    dbPath: env.DB_PATH ?? "./data/stockexchange.sqlite",
    adminToken: env.ADMIN_TOKEN ?? "",
    poll: {
      okx1mMs: 60_000,
      okx1h1dMs: 10 * 60_000,
      bestchangeMs: 10 * 60_000,
      seasonMs: 6 * 60 * 60_000,
    },
  };
}
