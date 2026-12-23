import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import type { Config } from "./config.js";
import { getBestRateSnapshots, getCandles, getLatestBcPage, getLatestClose, getSeason, getSetting, getStatuses, setSetting } from "./store/repo.js";
import { OKX_SYMBOL, OKX_TFS, type OkxTf } from "./collectors/okx.js";
import { BC_PAGES, type BcPage } from "./collectors/bestchange.js";
import { computeEffective } from "./analytics/effective.js";
import { buildRateHistory, mergeBest } from "./analytics/history.js";
import { decide, pctChange, type DecisionInput } from "./analytics/decision.js";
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
      "/api/effective", "/api/rates/history", "/api/recommendation", "/api/settings", "/api/settings/telegram-test",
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

  app.get("/api/effective", async () => effectiveSnapshot());

  app.get("/api/rates/history", async (req) => {
    const days = Math.min(Math.max(Number((req.query as { days?: string }).days ?? 7) || 7, 1), 730);
    return buildRateHistory(db, OKX_SYMBOL, days);
  });

  function closeNear(candles: Array<{ ts: number; close: number }>, ts: number): number | null {
    for (let i = candles.length - 1; i >= 0; i--) if (candles[i]!.ts <= ts) return candles[i]!.close;
    return null;
  }

  async function effectiveSnapshot() {
    const lastClose = getLatestClose(db, OKX_SYMBOL, "1m") ?? getLatestClose(db, OKX_SYMBOL, "1H") ?? getLatestClose(db, OKX_SYMBOL, "1D");
    const bestOf = (page: BcPage): number | null => getLatestBcPage(db, page)[0]?.rate ?? null;
    return computeEffective(Date.now(), lastClose?.close ?? null, {
      direct: bestOf("zec-card"),
      usdtCard: bestOf("usdt-trc20-card"),
      usdtSbp: bestOf("usdt-trc20-sbp"),
    });
  }

  app.get("/api/recommendation", async () => {
    const now = Date.now();
    const eff = await effectiveSnapshot();
    const hist = buildRateHistory(db, OKX_SYMBOL, 30);
    const series30 = mergeBest(hist.zecViaUsdt, hist.zecDirect);
    const current = eff.best?.rate ?? eff.zecUsdt ?? 0;

    const h1 = getCandles(db, OKX_SYMBOL, "1H", now - 2 * DAY, now);
    const d1 = getCandles(db, OKX_SYMBOL, "1D", now - 12 * DAY, now);
    const nowC = closeNear(h1, now) ?? closeNear(d1, now);
    const season = getSeason(db, new Date(now - 10 * DAY).toISOString().slice(0, 10));
    const input: DecisionInput = {
      current,
      series30,
      chg1h: pctChange(closeNear(h1, now - 60 * 60_000), nowC),
      chg24h: pctChange(closeNear(h1, now - DAY), nowC),
      chg7d: pctChange(closeNear(d1, now - 7 * DAY), nowC),
      seasonNow: season.at(-1)?.score ?? null,
      season7dAgo: season.at(-8)?.score ?? season[0]?.score ?? null,
    };
    return { decision: decide(input), effective: eff, spark: series30 };
  });

  // ---- settings (Telegram bot config stored in DB; env as fallback) ----

  function resolveTelegram(): { botToken: string; chatId: string; fromDb: boolean } {
    const botToken = getSetting(db, "tg_bot_token") ?? process.env.TELEGRAM_BOT_TOKEN ?? "";
    const chatId = getSetting(db, "tg_chat_id") ?? process.env.TELEGRAM_CHAT_ID ?? "";
    const fromDb = getSetting(db, "tg_bot_token") !== null;
    return { botToken, chatId, fromDb };
  }

  app.get("/api/settings", async () => {
    const tg = resolveTelegram();
    const mask = tg.botToken ? `${tg.botToken.slice(0, 4)}••••${tg.botToken.slice(-4)}` : null;
    return { telegram: { botTokenSet: tg.botToken !== "", botTokenMask: mask, fromEnv: !tg.fromDb && tg.botToken !== "", chatId: tg.chatId } };
  });

  app.post("/api/settings", async (req) => {
    const body = req.body as { telegram?: { botToken?: string; chatId?: string } } | null;
    const tg = body?.telegram ?? {};
    if (typeof tg.botToken === "string" && tg.botToken.trim() !== "") setSetting(db, "tg_bot_token", tg.botToken.trim());
    if (typeof tg.chatId === "string") setSetting(db, "tg_chat_id", tg.chatId.trim());
    const cur = resolveTelegram();
    return {
      ok: true,
      telegram: {
        botTokenSet: cur.botToken !== "",
        botTokenMask: cur.botToken ? `${cur.botToken.slice(0, 4)}••••${cur.botToken.slice(-4)}` : null,
        chatId: cur.chatId,
      },
    };
  });

  app.post("/api/settings/telegram-test", async () => {
    const tg = resolveTelegram();
    if (!tg.botToken || !tg.chatId) return { ok: false, error: "Заполните токен бота и chat_id" };
    const res = await tgSendMessage(tg.botToken, tg.chatId, "StockExchange: тестовое сообщение ✓");
    return res.ok ? { ok: true } : { ok: false, error: res.description ?? "send failed" };
  });
}
