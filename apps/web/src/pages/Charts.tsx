import { useState, type ReactNode } from "react";
import { CandleChart, LineChart } from "../components/Chart.js";
import { usePoll } from "../hooks.js";
import type { CandlesResp, RatesResp } from "../api.js";

const PERIODS = [
  { label: "День", tf: "5m", days: 1 },
  { label: "Неделя", tf: "1H", days: 7 },
  { label: "Месяц", tf: "4H", days: 31 },
  { label: "Год", tf: "1D", days: 366 },
] as const;

function PeriodPicker({ p, setP }: { p: number; setP: (i: number) => void }) {
  return (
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
  );
}

function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </div>
  );
}

function ChartBody({ state, empty, children }: { state: { data: unknown; error: string | null }; empty: boolean; children: () => ReactNode }) {
  if (state.error) return <div className="py-14 text-center text-sm text-zinc-500">Нет данных ({state.error})</div>;
  if (empty) return <div className="py-14 text-center text-sm text-zinc-500">Сбор данных…</div>;
  return <>{children()}</>;
}

export default function Charts() {
  const [p, setP] = useState(1);
  const period = PERIODS[p]!;
  const intraday = period.days <= 7;
  const candles = usePoll<CandlesResp>(`/api/candles?tf=${period.tf}&days=${period.days === 366 ? 400 : period.days}`, 60_000);
  const rates = usePoll<RatesResp>(`/api/rates/history?days=${period.days}`, 120_000);
  const r = rates.data;
  const picker = <PeriodPicker p={p} setP={setP} />;

  return (
    <div className="grid gap-4">
      <Card title="ZEC-USDT · OKX (свечи)" right={picker}>
        <ChartBody state={candles} empty={!candles.data || candles.data.rows.length === 0}>
          {() => <CandleChart key={`${period.tf}-${candles.data!.rows.length}`} rows={candles.data!.rows} />}
        </ChartBody>
      </Card>

      <Card title="USDT → RUB · лучшие курсы BestChange">
        <ChartBody state={rates} empty={!r || r.usdtRub.length === 0}>
          {() => (
          <LineChart
            key={`u-${period.label}`}
            intraday={intraday}
            series={[
              { name: "Карта", color: "#34d399", data: r!.usdtCard },
              { name: "СБП", color: "#818cf8", data: r!.usdtSbp },
              { name: "Лучший", color: "#fbbf24", data: r!.usdtRub },
            ]}
          />
          )}
        </ChartBody>
      </Card>

      <Card title="ZEC → RUB · сквозной курс (сравнение маршрутов)">
        <ChartBody state={rates} empty={!r || (r.zecViaUsdt.length === 0 && r.zecDirect.length === 0)}>
          {() => (
          <LineChart
            key={`z-${period.label}`}
            intraday={intraday}
            series={[
              { name: "Через USDT", color: "#34d399", data: r!.zecViaUsdt },
              { name: "Напрямую (BestChange)", color: "#f87171", data: r!.zecDirect },
            ]}
          />
          )}
        </ChartBody>
      </Card>
    </div>
  );
}
