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
  /** BestChange click-through link to the exchanger (relative, e.g. /click.php?id=..). */
  url: string;
  /** RUB received per 1 unit of the input currency. */
  rate: number;
  fromMin: number | null;
  fromMax: number | null;
  reserve: number | null;
  reviews: number | null;
  hasClaim: boolean;
}

/** BestChange numbers: spaces (incl. NBSP variants) group thousands; comma may be decimal. */
export function bcNum(s: string | undefined | null): number | null {
  if (!s) return null;
  let t = s.replace(/[\s\xa0\u2009\u202f]/g, "").trim();
  if (!t) return null;
  if (t.includes(".") && t.includes(",")) t = t.replace(/,/g, ""); // comma = thousands sep
  else if (t.includes(",")) t = t.replace(",", "."); // comma = decimal
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

const LIMIT_RE = (cls: string) => new RegExp(`class="${cls}"[^>]*>([^<]*)<`, "i");

/** Parse a BestChange rates page. Pure; row-oriented regexes on real markup. */
export function parseBcRows(html: string): BcRate[] {
  const out: BcRate[] = [];
  const chunks = html.split(/<tr onclick="ccl\(/).slice(1);
  for (const ch of chunks) {
    const name = /class="ca"[^>]*>([^<]+)</.exec(ch)?.[1];
    const rate = /<td class="bi">([\d\xa0\u2009\u202f .]+)\s*<small[^>]*>(RUB[^<]*)</.exec(ch);
    if (!name || !rate) continue; // header / promo / non-quote rows
    const r: BcRate = {
      changer: name.trim(),
      slug: /href="\/([a-z0-9-]+)-exchanger\.html"/.exec(ch)?.[1] ?? "",
      url: /href="(\/click\.php\?id=\d+[^"]*)"/.exec(ch)?.[1] ?? "",
      rate: bcNum(rate[1]) ?? NaN,
      fromMin: bcNum(/class="fm1"[^>]*>([^<]*)</.exec(ch)?.[1]?.replace(/^\D*/, "")),
      fromMax: bcNum(/class="fm2"[^>]*>([^<]*)</.exec(ch)?.[1]?.replace(/^\D*/, "")),
      reserve: bcNum(/class="ar arp"[^>]*>([^<]*)</.exec(ch)?.[1]),
      reviews: bcNum(/class="rwan"[^>]*>(?:<span class="claim">\d+<\/span>)?([^<]*)</.exec(ch)?.[1]),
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
