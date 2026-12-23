import { httpGet } from "./http.js";

export const SEASON_URL = "https://api.blockchaincenter.net/api/coin/altcoinseason/";

export interface SeasonEntry {
  day: string;
  score: number;
}

/** Parse the blockchaincenter payload; uses the 30-day window. Pure. */
export function parseSeasonBody(body: unknown): SeasonEntry[] {
  const score = (body as { score?: Record<string, Record<string, string>> })?.score;
  const win = score?.["30"];
  if (!win) return [];
  const out: SeasonEntry[] = [];
  for (const [day, value] of Object.entries(win)) {
    const n = Number(value);
    if (Number.isFinite(n) && /^\d{4}-\d{2}-\d{2}$/.test(day)) out.push({ day, score: Math.round(n) });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

export async function fetchSeason(): Promise<SeasonEntry[]> {
  const res = await httpGet(SEASON_URL);
  if (res.status !== 200) throw new Error(`season http ${res.status}`);
  return parseSeasonBody(JSON.parse(res.body));
}
