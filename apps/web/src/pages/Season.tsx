import { SeasonChart } from "../components/Chart.js";
import { usePoll } from "../hooks.js";
import type { SeasonResp } from "../api.js";

export default function Season() {
  const { data, error } = usePoll<SeasonResp>("/api/season?days=730", 10 * 60_000);
  const score = data?.latest?.score ?? null;
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Altcoin Season Index · blockchaincenter</h2>
        <div className="num text-2xl font-bold text-indigo-300">{score ?? "—"}<span className="text-sm text-zinc-500">/100</span></div>
      </div>
      {error || !data || data.series.length === 0 ? (
        <div className="py-20 text-center text-sm text-zinc-500">Нет данных {error ? `(${error})` : ""}</div>
      ) : (
        <SeasonChart series={data.series} />
      )}
      <p className="mt-2 text-xs text-zinc-600">
        Индекс: какой процент из топ‑50 альткоинов рос быстрее BTC за 90 дней. ≥75 — альтсезон, ≤25 — BTC-сезон.
      </p>
    </div>
  );
}
