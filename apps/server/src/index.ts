import Fastify from "fastify";
import { loadConfig } from "./config.js";
import { openDb } from "./store/db.js";
import { registerApi } from "./api.js";
import { startJobs, stopJobs } from "./scheduler.js";

const cfg = loadConfig();
const db = openDb(cfg.dbPath);

const app = Fastify({ logger: { transport: undefined, level: "info" } });
registerApi(app, db, cfg);

const jobs = startJobs(db, cfg, (m) => app.log.info(m));

async function shutdown(signal: string): Promise<void> {
  app.log.info(`received ${signal}, shutting down`);
  stopJobs(jobs);
  await app.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

app
  .listen({ port: cfg.port, host: cfg.host })
  .then(() => app.log.info(`StockExchange API on http://${cfg.host}:${cfg.port}`))
  .catch((e) => {
    app.log.error(e);
    process.exit(1);
  });
