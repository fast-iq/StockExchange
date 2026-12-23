import { usePoll } from "../hooks.js";
import type { EffectiveResp, SeasonResp, StatusResp } from "../api.js";
import { fmtRub, fmtUsd, fmtTime, fmtInt } from "../fmt.js";

const Card = ({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) => (
  <div className={`rounded-xl border border-zinc-800 bg-zinc-900 p-4 ${className}`}>
    {title && <div className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</div>}
    {children}
  </div>
);

export default function Dashboard() {
  const eff = usePoll<EffectiveResp>("/api/effective", 30_000);
  const season = usePoll<SeasonResp>("/api/season?days=7", 10 * 60_000);
  const status = usePoll<StatusResp>("/api/status", 60_000);

  if (eff.error?.includes("401")) return <Card>Нужен токен — укажите его в «Настройках».</Card>;

  const best = eff.data?.best ?? null;
  const score = season.data?.latest?.score ?? null;
  const phase = score == null ? "—" : score >= 75 ? "Альтсезон" : score <= 25 ? "BTC-сезон" : "Нейтрально";
  const phaseColor = score == null ? "text-zinc-400" : score >= 75 ? "text-emerald-300" : score <= 25 ? "text-orange-300" : "text-zinc-300";

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card title="Выгодный курс ZEC → RUB" className="md:col-span-2">
        <div className="num text-4xl font-bold text-emerald-300">{fmtRub(best?.rate)}</div>
        <div className="mt-1 text-sm text-zinc-400">
          за 1 ZEC · маршрут: <span className="text-zinc-200">{best?.label ?? "нет данных"}</span>
        </div>
        <div className="mt-4 space-y-1.5 text-sm">
          {(eff.data?.routes ?? []).map((r) => (
            <div key={r.id} className="flex items-baseline justify-between border-t border-zinc-800/60 pt-1.5">
              <span className={r.id === best?.id ? "text-emerald-300" : "text-zinc-400"}>{r.label}</span>
              <span className={`num font-medium ${r.id === best?.id ? "text-emerald-300" : "text-zinc-300"}`}>{fmtRub(r.rate)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 text-xs text-zinc-600">обновлено {fmtTime(eff.data?.ts)}</div>
      </Card>
      <div className="grid gap-4">
        <Card title="Сезонность">
          <div className={`num text-4xl font-bold ${phaseColor}`}>{score ?? "—"}<span className="text-lg text-zinc-500">/100</span></div>
          <div className={`mt-1 text-sm ${phaseColor}`}>{phase}</div>
        </Card>
        <Card title="Цена ZEC">
          <div className="num text-3xl font-bold">{fmtUsd(eff.data?.zecUsdt)}</div>
          <div className="mt-1 text-sm text-zinc-400">ZEC-USDT · OKX</div>
        </Card>
      </div>
      <Card title="Коллекторы" className="md:col-span-3">
        <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {(status.data?.collectors ?? []).map((c) => (
            <div key={c.name} className="flex items-center justify-between rounded-lg bg-zinc-950/60 px-3 py-2">
              <span className="text-zinc-400">{c.name}</span>
              <span className={c.last_error ? "text-orange-300" : "text-emerald-300"}>
                {c.last_error ? "⚠ " + (c.last_error.length > 24 ? c.last_error.slice(0, 24) + "…" : c.last_error) : fmtTime(c.last_ok_ts)}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
