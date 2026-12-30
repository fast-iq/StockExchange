import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import type { Config } from "./config.js";
import { getCandles, getLatestBcPage, getSeason, getSetting, getStatuses, getVerdicts, setSetting } from "./store/repo.js";
import { OKX_SYMBOL, OKX_TFS, type OkxTf } from "./collectors/okx.js";
import { BC_PAGES, type BcPage } from "./collectors/bestchange.js";
import { buildRateHistory } from "./analytics/history.js";
import { buildRecommendation, effectiveSnapshot } from "./analytics/recommendation.js";
import { evaluateVerdicts } from "./analytics/journal.js";
import { alertsEnabled, resolveTelegram } from "./alerts.js";
import { watchdogEnabled } from "./analytics/watchdog.js";
import { tgSendMessage } from "./telegram.js";
import pkg from "../package.json" with { type: "json" };

const DAY = 86_400_000;

export function registerApi(app: FastifyInstance, db: DatabaseSync, cfg: Config): void {
  // Guard: ADMIN_TOKEN protects everything except health/meta (auth hardening in later versions).
  app.addHook("onRequest", async (req, reply) => {
    if (!cfg.adminToken) return;
    if (req.url === "/api/health" || req.url === "/api/meta" || !req.url.startsWith("/api")) return;
    if (req.headers["x-auth-token"] !== cfg.adminToken) {
      await reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.get("/api/meta", async () => ({
    name: "StockExchange",
    version: pkg.version,
    endpoints: [
      "/api/health", "/api/status", "/api/candles", "/api/withdraw/latest", "/api/season",
      "/api/effective", "/api/rates/history", "/api/recommendation", "/api/verdicts", "/api/verdicts/report",
      "/api/position", "/api/settings", "/api/settings/telegram-test",
    ],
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

  app.get("/api/effective", async () => effectiveSnapshot(db));

  app.get("/api/rates/history", async (req) => {
    const days = Math.min(Math.max(Number((req.query as { days?: string }).days ?? 7) || 7, 1), 730);
    return buildRateHistory(db, OKX_SYMBOL, days);
  });

  app.get("/api/recommendation", async () => buildRecommendation(db));

  app.get("/api/verdicts", async (req) => {
    const days = Math.min(Math.max(Number((req.query as { days?: string }).days ?? 30) || 30, 1), 730);
    const rows = getVerdicts(db, Date.now() - days * DAY).map((v) => ({
      ...v,
      reasons: (() => {
        try {
          return JSON.parse(v.reasons) as string[];
        } catch {
          return [] as string[];
        }
      })(),
    }));
    return { rows };
  });

  app.get("/api/verdicts/report", async (req) => {
    const days = Math.min(Math.max(Number((req.query as { days?: string }).days ?? 90) || 90, 7), 730);
    return evaluateVerdicts(db, days);
  });

  // ---- settings (Telegram bot config stored in DB; env as fallback) ----

  function numSetting(key: string): number | null {
    const raw = getSetting(db, key);
    if (raw === null || raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function settingsPayload() {
    const tg = resolveTelegram(db);
    const mask = tg.botToken ? `${tg.botToken.slice(0, 4)}••••${tg.botToken.slice(-4)}` : null;
    return {
      telegram: { botTokenSet: tg.botToken !== "", botTokenMask: mask, fromEnv: !tg.fromDb && tg.botToken !== "", chatId: tg.chatId },
      alerts: { enabled: alertsEnabled(db) },
      watchdog: { enabled: watchdogEnabled(db) },
      position: { amount: numSetting("position.amount"), buyRate: numSetting("position.buyRate"), tpPct: numSetting("position.tpPct") },
      limit: { sellAbove: numSetting("limit.sellAbove") },
    };
  }

  function positionPayload() {
    const amount = numSetting("position.amount");
    const buyRate = numSetting("position.buyRate");
    const tpPct = numSetting("position.tpPct");
    const eff = effectiveSnapshot(db);
    const currentRate = eff.best?.rate ?? null;
    const valueRub = amount !== null && currentRate !== null ? amount * currentRate : null;
    const costRub = amount !== null && buyRate !== null ? amount * buyRate : null;
    const pnlRub = valueRub !== null && costRub !== null ? valueRub - costRub : null;
    const pnlPct = currentRate !== null && buyRate !== null && buyRate > 0 ? ((currentRate - buyRate) / buyRate) * 100 : null;
    const targetPrice = buyRate !== null && tpPct !== null ? buyRate * (1 + tpPct / 100) : null;
    return { amount, buyRate, tpPct, currentRate, valueRub, costRub, pnlRub, pnlPct, targetPrice };
  }

  app.get("/api/position", async () => positionPayload());

  app.get("/api/settings", async () => settingsPayload());

  app.post("/api/settings", async (req) => {
    const body = req.body as {
      telegram?: { botToken?: string; chatId?: string };
      alerts?: { enabled?: boolean };
      watchdog?: { enabled?: boolean };
      position?: { amount?: number | null; buyRate?: number | null; tpPct?: number | null };
      limit?: { sellAbove?: number | null };
    } | null;
    const tg = body?.telegram ?? {};
    if (typeof tg.botToken === "string" && tg.botToken.trim() !== "") setSetting(db, "tg_bot_token", tg.botToken.trim());
    if (typeof tg.chatId === "string") setSetting(db, "tg_chat_id", tg.chatId.trim());
    if (typeof body?.alerts?.enabled === "boolean") setSetting(db, "alerts_enabled", body.alerts.enabled ? "1" : "0");
    if (typeof body?.watchdog?.enabled === "boolean") setSetting(db, "watchdog.enabled", body.watchdog.enabled ? "1" : "0");
    const putNum = (key: string, v: number | null | undefined) => {
      if (v === undefined) return;
      setSetting(db, key, v === null || !Number.isFinite(v) ? "" : String(v));
    };
    putNum("position.amount", body?.position?.amount);
    putNum("position.buyRate", body?.position?.buyRate);
    putNum("position.tpPct", body?.position?.tpPct);
    const sellAbove = body?.limit?.sellAbove;
    if (sellAbove !== undefined) {
      putNum("limit.sellAbove", sellAbove);
      setSetting(db, "limit.state", ""); // re-arm при смене лимита
    }
    return { ok: true, ...settingsPayload() };
  });

  app.post("/api/settings/telegram-test", async () => {
    const tg = resolveTelegram(db);
    if (!tg.botToken || !tg.chatId) return { ok: false, error: "Заполните токен бота и chat_id" };
    const res = await tgSendMessage(tg.botToken, tg.chatId, "StockExchange: тестовое сообщение ✓");
    return res.ok ? { ok: true } : { ok: false, error: res.description ?? "send failed" };
  });
}
