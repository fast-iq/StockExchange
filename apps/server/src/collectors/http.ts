export const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0 StockExchangeBot/0.1";

export interface HttpResult {
  status: number;
  /** Decoded body: utf-8, or windows-1251 when the document declares it. */
  body: string;
  /** Raw bytes (for tests/fixtures). */
  bytes: Uint8Array;
}

export async function httpGet(url: string, timeoutMs = 25_000): Promise<HttpResult> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal, headers: { "User-Agent": USER_AGENT, "Accept-Language": "ru,en;q=0.8" } });
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, body: decodeBody(bytes), bytes };
  } finally {
    clearTimeout(timer);
  }
}

/** BestChange pages are windows-1251; everything else is utf-8. */
export function decodeBody(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048)).toLowerCase();
  const charset = /charset=["']?([a-z0-9-]+)/.exec(head)?.[1];
  if (charset && /cp-?1251|windows-?1251/i.test(charset)) return new TextDecoder("windows-1251").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}
