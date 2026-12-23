import { httpGet } from "./http.js";

export interface Candle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export const OKX_SYMBOL = "ZEC-USDT";
const OKX_URL = "https://www.okx.com/api/v5/market/candles";
export const OKX_TFS = ["1m", "5m", "1H", "4H", "1D"] as const;
export type OkxTf = (typeof OKX_TFS)[number];

/** Parse OKX /market/candles response. Pure; tolerates malformed rows. */
export function parseOkxBody(body: unknown): Candle[] {
  if (typeof body !== "object" || body === null) return [];
  const b = body as { code?: string; data?: unknown[][] };
  if (b.code !== "0" || !Array.isArray(b.data)) return [];
  const out: Candle[] = [];
  for (const r of b.data) {
    if (!Array.isArray(r) || r.length < 6) continue;
    const c: Candle = { ts: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[5]) };
    if ([c.ts, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite)) out.push(c);
  }
  // OKX returns newest first; keep a stable ascending order.
  return out.sort((a, b2) => a.ts - b2.ts);
}

export async function fetchOkxCandles(bar: OkxTf, limit = 300, afterTs?: number): Promise<Candle[]> {
  const url = new URL(OKX_URL);
  url.searchParams.set("instId", OKX_SYMBOL);
  url.searchParams.set("bar", bar);
  url.searchParams.set("limit", String(limit));
  if (afterTs !== undefined) url.searchParams.set("after", String(afterTs));
  const res = await httpGet(url.toString());
  if (res.status !== 200) throw new Error(`okx http ${res.status}`);
  return parseOkxBody(JSON.parse(res.body));
}

/** Backfill history by paging with `after` until `days` or 20 pages. */
export async function backfillOkxCandles(bar: OkxTf, days: number, onBatch: (rows: Candle[]) => void): Promise<number> {
  const stopTs = Date.now() - days * 86_400_000;
  let total = 0;
  let after: number | undefined;
  for (let page = 0; page < 20; page++) {
    const rows = await fetchOkxCandles(bar, 300, after);
    if (rows.length === 0) break;
    onBatch(rows);
    total += rows.length;
    const oldest = rows[0]!.ts;
    if (rows.length < 300 || oldest < stopTs) break;
    after = oldest;
  }
  return total;
}
