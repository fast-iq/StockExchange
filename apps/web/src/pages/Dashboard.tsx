import { usePoll } from "../hooks.js";
import type { PositionResp, RecommendationResp, StatusResp, VerdictReportResp, VerdictsResp } from "../api.js";
import { fmtRub, fmtUsd, fmtTime, fmtPct } from "../fmt.js";
import { LineChart } from "../components/Chart.js";

const Card = ({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) => (
  <div className={`rounded-xl border border-zinc-800 bg-zinc-900 p-4 ${className}`}>
    {title && <div className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</div>}
    {children}
  </div>
);

const VERDICT = {
  sell_now: { color: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", dot: "🟢", hint: "Окно выгодности открыто" },
  sell_plan: { color: "border-amber-500/60 bg-amber-500/10 text-amber-300", dot: "🟡", hint: "Хорошая зона для фиксации частями" },
  hold: { color: "border-zinc-600 bg-zinc-800/40 text-zinc-200", dot: "⚪", hint: "Нет сигнала — ждём" },
  not_sell: { color: "border-orange-500/60 bg-orange-500/10 text-orange-300", dot: "🔻", hint: "Низкая цена — не время" },
} as const;

function Chg({ label, v }: { label: string; v: number | null }) {
  const color = v == null ? "text-zinc-500" : v >= 0 ? "text-emerald-300" : "text-orange-300";
  return (
    <span className={`num rounded-md bg-zinc-950/70 px-2 py-1 text-xs font-medium ${color}`}>
      {label} {v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`}
    </span>
  );
}

export default function Dashboard() {
  const rec = usePoll<RecommendationResp>("/api/recommendation", 30_000);
  const status = usePoll<StatusResp>("/api/status", 60_000);
  const journal = usePoll<VerdictsResp>("/api/verdicts?days=14", 120_000);
  const report = usePoll<VerdictReportResp>("/api/verdicts/report?days=60", 300_000);
  const position = usePoll<PositionResp>("/api/position", 60_000);

  if (rec.error?.includes("401")) return <Card>Нужен токен — укажите его в «Настройках».</Card>;

  const d = rec.data?.decision ?? null;
  const eff = rec.data?.effective ?? null;
  const spark = rec.data?.spark ?? [];
  const best = eff?.best ?? null;
  const v = d ? VERDICT[d.verdict] : null;
  const seasonLine = d?.reasons.find((r) => r.includes("альтсезона")) ?? null;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {/* Hero: verdict */}
      {d && v && (
        <div className={`md:col-span-3 rounded-xl border p-5 ${v.color}`}>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div>
              <div className="text-3xl font-bold">{v.dot} {d.headline}</div>
              <div className="mt-1 text-sm opacity-80">{v.hint}</div>
            </div>
            <div className="ml-auto text-right">
              <div className="num text-4xl font-bold">{fmtRub(best?.rate)}</div>
              <div className="text-sm opacity-80">
                за 1 ZEC · <span className="font-medium">{best?.label ?? "нет данных"}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {spark.length >= 2 && (() => {
              const last = spark[spark.length - 1]!.rate;
              const prevDay = [...spark].reverse().find((p) => p.ts <= spark[spark.length - 1]!.ts - 86_400_000);
              const prevWeek = [...spark].reverse().find((p) => p.ts <= spark[spark.length - 1]!.ts - 7 * 86_400_000);
              return (
                <>
                  <Chg label="курс 24ч" v={prevDay ? ((last - prevDay.rate) / prevDay.rate) * 100 : null} />
                  <Chg label="курс 7д" v={prevWeek ? ((last - prevWeek.rate) / prevWeek.rate) * 100 : null} />
                  <Chg label="от макс.30д" v={d.vsBest30} />
                </>
              );
            })()}
            {d.percentile30 != null && (
              <span className="num rounded-md bg-zinc-950/70 px-2 py-1 text-xs font-medium text-zinc-300">
                перцентиль 30д: {d.percentile30}%
              </span>
            )}
          </div>

          {/* percentile bar */}
          {d.percentile30 != null && (
            <div className="mt-3">
              <div className="relative h-2 overflow-hidden rounded-full bg-zinc-950/80">
                <div className="absolute inset-y-0 left-[85%] w-px bg-emerald-400/60" />
                <div className="absolute inset-y-0 left-0 rounded-full bg-current opacity-60" style={{ width: `${d.percentile30}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[10px] uppercase tracking-wide opacity-60">
                <span>низ 30 дней</span><span>зона фиксации →</span>
              </div>
            </div>
          )}

          <ul className="mt-4 grid gap-1 text-sm md:grid-cols-2">
            {d.reasons.map((r, i) => (
              <li key={i} className="flex gap-2"><span className="opacity-60">—</span><span>{r}</span></li>
            ))}
          </ul>
        </div>
      )}

      {/* 30d effective sparkline */}
      <Card title="Курс ZEC → RUB · 30 дней" className="md:col-span-2">
        {spark.length >= 2 ? (
          <LineChart key={spark.length} intraday={false} heightClass="h-[220px] min-h-[180px]" series={[{ name: "ZEC→RUB", color: "#34d399", data: spark }]} />
        ) : (
          <div className="py-14 text-center text-sm text-zinc-500">Накапливаем историю курса…</div>
        )}
      </Card>

      {/* KPI */}
      <div className="grid gap-4">
        <Card title="Цена ZEC">
          <div className="num text-3xl font-bold">{fmtUsd(eff?.zecUsdt)}</div>
          <div className="mt-1 text-sm text-zinc-400">ZEC-USDT · OKX</div>
        </Card>
        <Card title="Сезонность">
          <div className="text-sm text-zinc-300">{seasonLine ?? "—"}</div>
          <div className="mt-2 text-xs text-zinc-600">выше 75 — альтсезон, ниже 25 — BTC-сезон</div>
        </Card>
      </div>

      {/* routes */}
      <Card title="Маршруты вывода" className="md:col-span-2">
        <div className="space-y-1.5 text-sm">
          {(eff?.routes ?? []).map((r) => (
            <div key={r.id} className="flex items-baseline justify-between border-t border-zinc-800/60 pt-1.5">
              <span className={r.id === best?.id ? "text-emerald-300" : "text-zinc-400"}>{r.label}</span>
              <span className={`num font-medium ${r.id === best?.id ? "text-emerald-300" : "text-zinc-300"}`}>{fmtRub(r.rate)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 text-xs text-zinc-600">
          обновлено {fmtTime(eff?.ts)}
          {eff?.liquidity?.reserveZec != null && (
            <> · резерв лучшего маршрута ~{eff.liquidity.reserveZec} ZEC</>
          )}
        </div>
      </Card>

      {/* position & exit plan */}
      <Card title="Позиция · план выхода" className="md:col-span-3">
        {position.data && position.data.amount !== null ? (
          <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-xs text-zinc-500">Объём · вложено</div>
              <div className="num">{position.data.amount} ZEC · {fmtRub(position.data.costRub)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Стоимость сейчас</div>
              <div className="num">{fmtRub(position.data.valueRub)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">PnL</div>
              <div className={`num ${position.data.pnlRub === null ? "" : position.data.pnlRub >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                {position.data.pnlRub === null ? "—" : `${position.data.pnlRub >= 0 ? "+" : ""}${fmtRub(position.data.pnlRub)} (${position.data.pnlPct?.toFixed(1)}%)`}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-500">Цели</div>
              <div className="text-xs text-zinc-300">
                {position.data.targetPrice !== null ? <>тейк-профит {position.data.tpPct}% → цель {fmtRub(position.data.targetPrice)} (≈{fmtRub(position.data.amount * position.data.targetPrice)})</> : "тейк-профит не задан"}
                {eff?.liquidity?.reserveZec != null && (
                  <div className="mt-1 text-zinc-500">
                    резерв маршрута ~{eff.liquidity.reserveZec} ZEC → {position.data.amount > eff.liquidity.reserveZec ? `выход в ${Math.ceil(position.data.amount / eff.liquidity.reserveZec)} транша` : "хватает на весь объём"}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="py-4 text-center text-sm text-zinc-500">
            Укажите объём и цену закупки в «Настройках» — появится PnL, план выхода частями и целевые алерты.
          </div>
        )}
      </Card>

      {/* verdict journal + self-assessment */}
      <Card title="Лента вердиктов · 14 дней" className="md:col-span-2">
        {(journal.data?.rows.length ?? 0) === 0 ? (
          <div className="py-6 text-center text-sm text-zinc-500">Журнал начнётся с ближайшего цикла опроса.</div>
        ) : (
          <div className="max-h-64 overflow-y-auto text-sm">
            {[...(journal.data?.rows ?? [])].reverse().map((r) => (
              <div key={r.ts} className="flex items-baseline gap-3 border-t border-zinc-800/60 py-1.5 first:border-t-0">
                <span className="w-24 shrink-0 text-xs text-zinc-500">{fmtTime(r.ts)}</span>
                <span className="w-4">{VERDICT[r.verdict].dot}</span>
                <span className={`w-20 shrink-0 text-xs ${VERDICT[r.verdict].color.split(" ").pop()}`}>{r.verdict}</span>
                <span className="num w-10 shrink-0 text-xs text-zinc-400">{r.score ?? "—"}</span>
                <span className="num w-24 shrink-0 text-zinc-300">{fmtRub(r.rate)}</span>
                <span className="hidden truncate text-xs text-zinc-500 sm:block">{r.reasons[0] ?? ""}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Самооценка · 60 дней">
        {report.data && report.data.summary.some((s) => s.evaluated > 0) ? (
          <div className="space-y-1.5 text-sm">
            {report.data!.summary.filter((s) => s.evaluated > 0).map((s) => (
              <div key={s.verdict} className="flex items-baseline justify-between border-t border-zinc-800/60 pt-1.5 first:border-t-0 first:pt-0">
                <span>{VERDICT[s.verdict as keyof typeof VERDICT]?.dot} {s.verdict}</span>
                <span className="num text-zinc-300">{s.correct}/{s.evaluated} · сред. исход {s.avgOutcomePct == null ? "—" : `${s.avgOutcomePct > 0 ? "+" : ""}${s.avgOutcomePct}%`}</span>
              </div>
            ))}
            <div className="pt-1 text-xs text-zinc-600">«продающие» правы, когда через 7 дней курс ниже; hold не оценивается</div>
          </div>
        ) : (
          <div className="py-6 text-center text-sm text-zinc-500">Оценок пока нет — нужны вердикты старше 7 дней с накопленным рядом.</div>
        )}
      </Card>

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
