const TOKEN_KEY = "sx-admin-token";

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}
export function setToken(t: string): void {
  localStorage.setItem(TOKEN_KEY, t.trim());
}

export async function api<T>(path: string): Promise<T> {
  const headers: Record<string, string> = {};
  const t = getToken();
  if (t) headers["x-auth-token"] = t;
  const res = await fetch(path, { headers });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return (await res.json()) as T;
}

export interface Candle { ts: number; open: number; high: number; low: number; close: number; volume: number }
export interface CandlesResp { symbol?: string; tf: string; rows: Candle[]; error?: string }
export interface EffectiveRoute { id: string; label: string; rate: number | null }
export interface EffectiveResp { ts: number; zecUsdt: number | null; routes: EffectiveRoute[]; best: EffectiveRoute | null }
export interface BcRow { changer: string; slug: string; rate: number; fromMin: number | null; fromMax: number | null; reserve: number | null; reviews: number | null; hasClaim: number; ts: number }
export interface BcPageData { ts: number | null; best: BcRow | null; rows: BcRow[] }
export type WithdrawResp = Record<string, BcPageData>;
export interface SeasonPoint { day: string; score: number }
export interface SeasonResp { latest: SeasonPoint | null; series: SeasonPoint[] }
export interface CollectorStatus { name: string; last_ok_ts: number | null; last_error: string | null }
export interface StatusResp { collectors: CollectorStatus[] }
