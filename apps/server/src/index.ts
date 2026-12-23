import Fastify from "fastify";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { loadConfig } from "./config.js";
import { openDb } from "./store/db.js";
import { registerApi } from "./api.js";
import { registerSecurityHeaders } from "./security-headers.js";
import { startJobs, stopJobs } from "./scheduler.js";

const cfg = loadConfig();
const db = openDb(cfg.dbPath);

const app = Fastify({ logger: { transport: undefined, level: "info" } });
registerSecurityHeaders(app);
const webDist = resolve(process.env.WEB_DIST ?? "../web/dist");
if (existsSync(resolve(webDist, "index.html"))) {
  await app.register(fastifyStatic, { root: webDist });
  app.log.info(`serving web from ${webDist}`);
}
registerApi(app, db, cfg);
// SPA fallback: any non-API GET renders the app shell.
app.setNotFoundHandler(async (req, reply) => {
  if (!req.url.startsWith("/api") && req.method === "GET") {
    try {
      return await reply.sendFile("index.html");
    } catch {
      return reply.code(404).send({ error: "not found" });
    }
  }
  return reply.code(404).send({ error: "not found" });
});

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
