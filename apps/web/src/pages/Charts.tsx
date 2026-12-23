import { useState } from "react";
import { CandleChart } from "../components/Chart.js";
import { usePoll } from "../hooks.js";
import type { CandlesResp } from "../api.js";

const PERIODS = [
  { label: "День", tf: "5m", days: 1 },
  { label: "Неделя", tf: "1H", days: 7 },
  { label: "Месяц", tf: "4H", days: 31 },
  { label: "Год", tf: "1D", days: 400 },
] as const;

export default function Charts() {
  const [p, setP] = useState(1);
  const period = PERIODS[p]!;
  const { data, error } = usePoll<CandlesResp>(`/api/candles?tf=${period.tf}&days=${period.days}`, 60_000);
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">ZEC-USDT · OKX</h2>
        <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
          {PERIODS.map((pp, i) => (
            <button
              key={pp.label}
              onClick={() => setP(i)}
              className={`rounded-md px-3 py-1.5 text-sm transition ${i === p ? "bg-emerald-500/15 text-emerald-300" : "text-zinc-400 hover:text-zinc-200"}`}
            >
              {pp.label}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <div className="py-20 text-center text-sm text-zinc-500">Нет данных ({error})</div>
      ) : data && data.rows.length > 0 ? (
        <CandleChart key={`${period.tf}-${data.rows.length}`} rows={data.rows} />
      ) : (
        <div className="py-20 text-center text-sm text-zinc-500">Сбор данных…</div>
      )}
    </div>
  );
}
