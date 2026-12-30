import { httpGet } from "./http.js";
import type { Candle, OkxTf } from "./okx.js";

/** Second opinion on ZEC-USD price. Rows live in `candles` under this symbol. */
export const GATE_SYMBOL = "ZEC-USDT#GATE";
const GATE_URL = "https://api.gateio.ws/api/v4/spot/candlesticks";
const TF_MAP: Record<OkxTf, string> = { "1m": "1m", "5m": "5m", "1H": "1h", "4H": "4h", "1D": "1d" };

/**
 * Gate /spot/candlesticks rows: [ts_sec, quote_volume, close, high, low, open, base_volume, closed].
 * Pure parser; tolerates malformed rows; returns ascending order.
 */
export function parseGateBody(body: unknown): Candle[] {
  if (!Array.isArray(body)) return [];
  const out: Candle[] = [];
  for (const r of body) {
    if (!Array.isArray(r) || r.length < 7) continue;
    const c: Candle = {
      ts: Number(r[0]) * 1000,
      open: Number(r[5]),
      high: Number(r[3]),
      low: Number(r[4]),
      close: Number(r[2]),
      volume: Number(r[6]),
    };
    if ([c.ts, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite)) out.push(c);
  }
  return out.sort((a, b) => a.ts - b.ts);
}

export async function fetchGateCandles(bar: OkxTf, limit = 300): Promise<Candle[]> {
  const url = new URL(GATE_URL);
  url.searchParams.set("currency_pair", "ZEC_USDT");
  url.searchParams.set("interval", TF_MAP[bar]);
  url.searchParams.set("limit", String(Math.min(limit, 1000)));
  const res = await httpGet(url.toString());
  if (res.status !== 200) throw new Error(`gate http ${res.status}`);
  return parseGateBody(JSON.parse(res.body));
}

/** Median close across price sources for the current moment (guards single-source glitches). */
export function medianClose(closes: number[]): number | null {
  const v = closes.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}
