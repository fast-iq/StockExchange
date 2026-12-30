const TOKEN_KEY = "sx-admin-token";

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}
export function setToken(t: string): void {
  localStorage.setItem(TOKEN_KEY, t.trim());
}

const SERVER_KEY = "sx-ser…url";

/** Base URL override for non-browser shells (Android app). Empty = same origin. */
export function getServerUrl(): string {
  return localStorage.getItem(SERVER_KEY) ?? "";
}
export function setServerUrl(u: string): void {
  const v = u.trim().replace(/\/+$/, "");
  if (v) localStorage.setItem(SERVER_KEY, v);
  else localStorage.removeItem(SERVER_KEY);
}
export function isNativeShell(): boolean {
  return (window as unknown as { Capacitor?: unknown }).Capacitor !== undefined || location.protocol.startsWith("file:");
}

export async function api<T>(path: string): Promise<T> {
  return request<T>(path, "GET");
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, "POST", body);
}

async function request<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const t = getToken();
  if (t) headers["x-auth-token"] = t;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(getServerUrl() + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return (await res.json()) as T;
}

export interface Candle { ts: number; open: number; high: number; low: number; close: number; volume: number }
export interface CandlesResp { symbol?: string; tf: string; rows: Candle[]; error?: string }
export interface EffectiveRoute { id: string; label: string; rate: number | null }
export interface EffectiveResp { ts: number; zecUsdt: number | null; routes: EffectiveRoute[]; best: EffectiveRoute | null; liquidity: { reserveZec: number | null } | null }
export interface BcRow { changer: string; slug: string; url: string; rate: number; fromMin: number | null; fromMax: number | null; reserve: number | null; reviews: number | null; hasClaim: number; ts: number }
export interface BcPageData { ts: number | null; best: BcRow | null; rows: BcRow[] }
export type WithdrawResp = Record<string, BcPageData>;
export interface SeasonPoint { day: string; score: number }
export interface SeasonResp { latest: SeasonPoint | null; series: SeasonPoint[] }
export interface CollectorStatus { name: string; last_ok_ts: number | null; last_error: string | null }
export interface StatusResp { collectors: CollectorStatus[] }
export interface RatePoint { ts: number; rate: number }
export interface RatesResp {
  days: number;
  usdtCard: RatePoint[];
  usdtSbp: RatePoint[];
  usdtRub: RatePoint[];
  zecDirect: RatePoint[];
  zecViaUsdt: RatePoint[];
}
export interface SettingsResp {
  telegram: { botTokenSet: boolean; botTokenMask: string | null; fromEnv?: boolean; chatId: string };
  alerts?: { enabled: boolean };
  watchdog?: { enabled: boolean };
  position?: { amount: number | null; buyRate: number | null; tpPct: number | null };
  limit?: { sellAbove: number | null };
}
export interface PositionResp {
  amount: number | null;
  buyRate: number | null;
  tpPct: number | null;
  currentRate: number | null;
  valueRub: number | null;
  costRub: number | null;
  pnlRub: number | null;
  pnlPct: number | null;
  targetPrice: number | null;
}
export interface Decision {
  verdict: "sell_now" | "sell_plan" | "hold" | "not_sell";
  headline: string;
  percentile30: number | null;
  best30: number | null;
  best30Ts: number | null;
  vsBest30: number | null;
  score: number;
  regime: "up" | "down" | "flat" | null;
  reasons: string[];
}
export interface RecommendationResp { decision: Decision; effective: EffectiveResp; spark: RatePoint[] }
export interface VerdictRow {
  ts: number;
  verdict: "sell_now" | "sell_plan" | "hold" | "not_sell";
  score: number | null;
  regime: string | null;
  percentile30: number | null;
  best30: number | null;
  vsBest30: number | null;
  rate: number | null;
  reasons: string[];
}
export interface VerdictsResp { rows: VerdictRow[] }
export interface VerdictEval { ts: number; verdict: string; rate: number | null; outcomePct: number | null; correct: boolean | null }
export interface VerdictReportResp { rows: VerdictEval[]; summary: Array<{ verdict: string; evaluated: number; correct: number; avgOutcomePct: number | null }> }
