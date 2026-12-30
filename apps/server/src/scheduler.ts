import type { DatabaseSync } from "node:sqlite";
import type { Config } from "./config.js";
import { insertBcSnapshot, setCollectorStatus, upsertCandles, upsertSeason } from "./store/repo.js";
import { backfillOkxCandles, fetchOkxCandles, OKX_SYMBOL } from "./collectors/okx.js";
import { fetchGateCandles, GATE_SYMBOL } from "./collectors/gate.js";
import { BC_PAGES, fetchBcPage, type BcPage } from "./collectors/bestchange.js";
import { fetchSeason } from "./collectors/season.js";
import { runAlertCycle } from "./alerts.js";
import { runWatchdog } from "./analytics/watchdog.js";
import { runMaintenance } from "./analytics/maintenance.js";

export interface Jobs {
  timers: NodeJS.Timeout[];
}

/** Kick off all collectors: immediate bootstrapping, then interval polling. */
export function startJobs(db: DatabaseSync, cfg: Config, log: (msg: string) => void = console.log): Jobs {
  const timers: NodeJS.Timeout[] = [];

  const guard = (name: string, fn: () => Promise<number | void>) => async () => {
    try {
      const n = await fn();
      setCollectorStatus(db, name, true);
      if (typeof n === "number") log(`[collector:${name}] ${n} rows`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setCollectorStatus(db, name, false, msg);
      log(`[collector:${name}] ERROR ${msg}`);
    }
  };

  const every = (name: string, ms: number, fn: () => Promise<number | void>, jitterMs = 0) => {
    timers.push(setInterval(() => {
      const wait = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
      setTimeout(() => void guard(name, fn)(), wait);
    }, ms));
  };

  // Bootstrapping runs sequentially to keep a gentle request rate.
  void (async () => {
    for (const [tf, days] of [["1D", 400], ["1H", 30], ["4H", 400], ["5m", 2]] as const) {
      await guard(`okx-backfill-${tf}`, async () => backfillOkxCandles(tf, days, (rows) => upsertCandles(db, OKX_SYMBOL, tf, rows)))();
    }
    for (const page of Object.keys(BC_PAGES) as BcPage[]) {
      await guard(`bestchange:${page}`, async () => insertBcSnapshot(db, page, Date.now(), await fetchBcPage(page)))();
      await new Promise((r) => setTimeout(r, 4000));
    }
    await guard("season", async () => upsertSeason(db, await fetchSeason()))();
  })();

  every("okx-1m", cfg.poll.okx1mMs, async () => upsertCandles(db, OKX_SYMBOL, "1m", await fetchOkxCandles("1m", 120)));
  // Second price source (median in effectiveSnapshot). Separate status cards.
  every("gate-1m", cfg.poll.okx1mMs, async () => upsertCandles(db, GATE_SYMBOL, "1m", await fetchGateCandles("1m", 120)));
  every("gate-1h1d", cfg.poll.okx1h1dMs, async () => {
    let n = upsertCandles(db, GATE_SYMBOL, "5m", await fetchGateCandles("5m", 300));
    n += upsertCandles(db, GATE_SYMBOL, "1H", await fetchGateCandles("1H", 300));
    n += upsertCandles(db, GATE_SYMBOL, "4H", await fetchGateCandles("4H", 300));
    n += upsertCandles(db, GATE_SYMBOL, "1D", await fetchGateCandles("1D", 300));
    return n;
  }, 20_000);
  every("okx-1h1d", cfg.poll.okx1h1dMs, async () => {
    let n = upsertCandles(db, OKX_SYMBOL, "1H", await fetchOkxCandles("1H", 300));
    n += upsertCandles(db, OKX_SYMBOL, "1D", await fetchOkxCandles("1D", 300));
    n += upsertCandles(db, OKX_SYMBOL, "5m", await fetchOkxCandles("5m", 300));
    n += upsertCandles(db, OKX_SYMBOL, "4H", await fetchOkxCandles("4H", 300));
    return n;
  });
  // ±jitter: bestchange bans bursts/fixed-interval fingerprints quickly.
  every("bestchange", cfg.poll.bestchangeMs, async () => {
    let n = 0;
    for (const page of Object.keys(BC_PAGES) as BcPage[]) {
      n += insertBcSnapshot(db, page, Date.now(), await fetchBcPage(page));
      await new Promise((r) => setTimeout(r, 4000));
    }
    return n;
  }, 60_000);
  every("season", cfg.poll.seasonMs, async () => upsertSeason(db, await fetchSeason()));

  // Alert engine: first check 3 min after boot (collectors fill data), then every 10 min.
  const alertTick = () =>
    guard("alerts", async () => {
      await runAlertCycle(db, log);
    })();
  const boot = setTimeout(alertTick, 180_000);
  timers.push(setInterval(alertTick, 600_000));
  (timers as unknown as { boot?: NodeJS.Timeout }).boot = boot;

  // Watchdog: collector silence control, every 5 min (first pass once bootstrap had a chance).
  const watchdogTick = () =>
    guard("watchdog", async () => {
      await runWatchdog(db, cfg.poll, log);
    })();
  timers.push(setTimeout(watchdogTick, 240_000));
  timers.push(setInterval(watchdogTick, 300_000));

  // Daily maintenance: DB snapshot + retention trim. First pass 10 min after boot.
  if (cfg.backup.enabled) {
    const maintTick = () =>
      guard("maintenance", async () => {
        const rep = runMaintenance(db, cfg.backup.dir, cfg.backup.keepDays);
        log(`[maintenance] backup=${rep.backup ?? "skip"} trimmed=${JSON.stringify(rep.retention.deleted)} vacuum=${rep.vacuumed}`);
      })();
    timers.push(setTimeout(maintTick, 600_000));
    timers.push(setInterval(maintTick, 24 * 60 * 60_000));
  }

  return { timers };
}

export function stopJobs(jobs: Jobs): void {
  for (const t of jobs.timers) clearInterval(t);
  const boot = (jobs.timers as unknown as { boot?: NodeJS.Timeout }).boot;
  if (boot) clearTimeout(boot);
}
