import { httpGet } from "./http.js";

export const BC_BASE = "https://www.bestchange.ru";

export const BC_PAGES = {
  "zec-card": "/zcash-to-visa-mastercard-rub.html",
  "usdt-trc20-card": "/tether-trc20-to-visa-mastercard-rub.html",
  "usdt-trc20-sbp": "/tether-trc20-to-sbp.html",
} as const;

export type BcPage = keyof typeof BC_PAGES;

export interface BcRate {
  changer: string;
  slug: string;
  /** RUB received per 1 unit of the input currency. */
  rate: number;
  fromMin: number | null;
  fromMax: number | null;
  reserve: number | null;
  reviews: number | null;
  hasClaim: boolean;
}

const NBSP = /[    ]/g;

function num(s: string | undefined): number | null {
  if (!s) return null;
  const v = Number(s.replace(NBSP, "").replace(/,/g, "."));
  return Number.isFinite(v) ? v : null;
}

/** Parse a BestChange rates page. Pure; row-oriented regexes on real markup. */
export function parseBcRows(html: string): BcRate[] {
  const out: BcRate[] = [];
  const chunks = html.split(/<tr onclick="ccl\(/).slice(1);
  for (const ch of chunks) {
    const name = /class="ca"[^>]*>([^<]+)</.exec(ch)?.[1];
    const rate = /<td class="bi">([\d    .]+)\s*<small[^>]*>(RUB[^<]*)</.exec(ch);
    if (!name || !rate) continue; // header / promo / non-quote rows
    const r: BcRate = {
      changer: name.trim(),
      slug: /href="\/([a-z0-9-]+)-exchanger\.html"/.exec(ch)?.[1] ?? "",
      rate: num(rate[1]) ?? NaN,
      fromMin: num(/от\s+([\d.]+)/.exec(ch)?.[1]),
      fromMax: num(/до\s+([\d.]+)/.exec(ch)?.[1]),
      reserve: num(/class="ar arp"[^>]*>([\d    ]+)</.exec(ch)?.[1]),
      reviews: num(/class="rwan"[^>]*>(?:<span class="claim">\d+<\/span>)?(\d+)</.exec(ch)?.[1]),
      hasClaim: /class="claim"/.test(ch),
    };
    if (Number.isFinite(r.rate) && r.rate > 0) out.push(r);
  }
  return out;
}

export async function fetchBcPage(page: BcPage): Promise<BcRate[]> {
  const res = await httpGet(BC_BASE + BC_PAGES[page]);
  if (res.status === 429) throw new Error("bestchange rate-limited (429)");
  if (res.status !== 200) throw new Error(`bestchange http ${res.status}`);
  return parseBcRows(res.body);
}
