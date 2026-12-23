import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import type { Config } from "./config.js";
import { getCandles, getLatestBcPage, getLatestClose, getSeason, getStatuses } from "./store/repo.js";
import { OKX_SYMBOL, OKX_TFS, type OkxTf } from "./collectors/okx.js";
import { BC_PAGES, type BcPage } from "./collectors/bestchange.js";
import { computeEffective } from "./analytics/effective.js";
import pkg from "../package.json" with { type: "json" };

const DAY = 86_400_000;

export function registerApi(app: FastifyInstance, db: DatabaseSync, cfg: Config): void {
  // Guard: ADMIN_TOKEN protects everything except health (v0.1; auth hardening in v0.2).
  app.addHook("onRequest", async (req, reply) => {
    if (!cfg.adminToken) return;
    if (req.url === "/api/health" || !req.url.startsWith("/api")) return;
    if (req.headers["x-auth-token"] !== cfg.adminToken) {
      await reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.get("/api/meta", async () => ({
    name: "StockExchange",
    version: pkg.version,
    endpoints: ["/api/health", "/api/status", "/api/candles", "/api/withdraw/latest", "/api/season", "/api/effective"],
  }));

  app.get("/api/health", async () => ({ ok: true, ts: Date.now() }));

  app.get("/api/status", async () => ({ collectors: getStatuses(db) }));

  app.get("/api/candles", async (req) => {
    const q = req.query as { tf?: string; days?: string };
    const tf = (q.tf ?? "1D") as OkxTf;
    if (!OKX_TFS.includes(tf)) return { error: `tf must be one of ${OKX_TFS.join(",")}`, rows: [] };
    const days = Math.min(Math.max(Number(q.days ?? 7) || 7, 1), 1460);
    return { symbol: OKX_SYMBOL, tf, rows: getCandles(db, OKX_SYMBOL, tf, Date.now() - days * DAY, Date.now()) };
  });

  app.get("/api/withdraw/latest", async () => {
    const out: Record<string, unknown> = {};
    for (const page of Object.keys(BC_PAGES) as BcPage[]) {
      const rows = getLatestBcPage(db, page);
      out[page] = { ts: rows[0]?.ts ?? null, best: rows[0] ?? null, rows: rows.slice(0, 25) };
    }
    return out;
  });

  app.get("/api/season", async (req) => {
    const days = Math.min(Math.max(Number((req.query as { days?: string }).days ?? 400) || 400, 1), 4000);
    const series = getSeason(db, new Date(Date.now() - days * DAY).toISOString().slice(0, 10));
    return { latest: series.at(-1) ?? null, series };
  });

  app.get("/api/effective", async () => {
    const lastClose = getLatestClose(db, OKX_SYMBOL, "1m") ?? getLatestClose(db, OKX_SYMBOL, "1H") ?? getLatestClose(db, OKX_SYMBOL, "1D");
    const bestOf = (page: BcPage): number | null => getLatestBcPage(db, page)[0]?.rate ?? null;
    return computeEffective(Date.now(), lastClose?.close ?? null, {
      direct: bestOf("zec-card"),
      usdtCard: bestOf("usdt-trc20-card"),
      usdtSbp: bestOf("usdt-trc20-sbp"),
    });
  });
}
