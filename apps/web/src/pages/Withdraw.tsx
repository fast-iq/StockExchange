import { useState } from "react";
import { usePoll } from "../hooks.js";
import type { WithdrawResp } from "../api.js";
import { fmtRub, fmtInt, fmtTime } from "../fmt.js";

const PAGE_META: Record<string, { label: string; unit: string }> = {
  "zec-card": { label: "ZEC → карта", unit: "ZEC" },
  "usdt-trc20-card": { label: "USDT (TRC20) → карта", unit: "USDT" },
  "usdt-trc20-sbp": { label: "USDT (TRC20) → СБП", unit: "USDT" },
};

const nfQty = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 });

function limitText(min: number | null, max: number | null, unit: string): string {
  if (min == null && max == null) return "—";
  const lo = min == null ? "0" : nfQty.format(min);
  const hi = max == null ? "∞" : nfQty.format(max);
  return `${lo} – ${hi} ${unit}`;
}

export default function Withdraw() {
  const { data, error } = usePoll<WithdrawResp>("/api/withdraw/latest", 60_000);
  const keys = data ? Object.keys(data) : Object.keys(PAGE_META);
  const [tab, setTab] = useState<string>("zec-card");
  const [qty, setQty] = useState<string>("");
  const page = data?.[tab];
  const meta = PAGE_META[tab] ?? { label: tab, unit: "" };
  const q = Number(qty.replace(",", "."));
  const amount = Number.isFinite(q) && q > 0 ? q : null;

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Рынок вывода · BestChange</h2>
        <div className="flex flex-wrap gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
          {keys.map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded-md px-3 py-1.5 text-sm transition ${k === tab ? "bg-emerald-500/15 text-emerald-300" : "text-zinc-400 hover:text-zinc-200"}`}
            >
              {PAGE_META[k]?.label ?? k}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="py-16 text-center text-sm text-zinc-500">Нет данных ({error})</div>
      ) : !page || page.rows.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-500">Ожидание первого опроса обменников…</div>
      ) : (
        <>
          {/* Calculator */}
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 px-4 py-3">
            <span className="text-sm text-zinc-400">Калькулятор: отдаю</span>
            <input
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              inputMode="decimal"
              placeholder={`кол-во ${meta.unit}`}
              className="num w-32 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm outline-none focus:border-emerald-500"
            />
            <span className="text-sm text-zinc-500">{meta.unit}</span>
            {amount != null && page.best && (
              <span className="text-sm">
                по лучшему курсу ({page.best.changer}) получите{" "}
                <span className="num font-semibold text-emerald-300">{fmtRub(amount * page.best.rate)}</span>
              </span>
            )}
            {amount != null && page.best && (amount * page.best.rate) > (page.best.reserve ?? Infinity) && (
              <span className="text-xs text-orange-300">⚠ резерв меньше суммы — курс может не хватить</span>
            )}
          </div>

          <div className="mb-2 text-sm text-zinc-400">
            Лучший: <span className="font-semibold text-emerald-300">{page.best?.changer} — {fmtRub(page.best?.rate)}</span>
            <span className="ml-3 text-xs text-zinc-600">снимок {fmtTime(page.ts)}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-left text-xs uppercase tracking-wide text-zinc-500">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Обменник</th>
                  <th className="py-2 pr-3 text-right">Курс, ₽/1 {meta.unit}</th>
                  {amount != null && <th className="py-2 pr-3 text-right">Получите за {nfQty.format(amount)} {meta.unit}</th>}
                  <th className="py-2 pr-3 text-right">Лимит отдачи</th>
                  <th className="py-2 pr-3 text-right">Резерв ₽</th>
                  <th className="py-2 pr-3 text-right">Отзывы</th>
                  <th className="py-2 text-right">Переход</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r, i) => {
                  const outOfLimits = amount != null && ((r.fromMin != null && amount < r.fromMin) || (r.fromMax != null && amount > r.fromMax));
                  return (
                    <tr key={r.slug + i} className={`border-b border-zinc-800/50 ${i === 0 ? "bg-emerald-500/5" : ""}`}>
                      <td className="py-2 pr-3 text-zinc-500">{i + 1}</td>
                      <td className="py-2 pr-3">
                        <a className="text-zinc-200 hover:text-emerald-300" href={`https://www.bestchange.ru/${r.slug}-exchanger.html`} target="_blank" rel="noreferrer" title="Страница обменника на BestChange (отзывы)">
                          {r.changer}
                        </a>
                      </td>
                      <td className={`num py-2 pr-3 text-right font-medium ${i === 0 ? "text-emerald-300" : ""}`}>{fmtRub(r.rate)}</td>
                      {amount != null && (
                        <td className={`num py-2 pr-3 text-right ${outOfLimits ? "text-zinc-600" : "text-zinc-200"}`}>
                          {fmtRub(amount * r.rate)}
                          {outOfLimits && <span className="ml-1 text-xs text-orange-300" title="сумма вне лимитов обменник">вне лимита</span>}
                        </td>
                      )}
                      <td className="num py-2 pr-3 text-right text-zinc-400">{limitText(r.fromMin, r.fromMax, meta.unit)}</td>
                      <td className="num py-2 pr-3 text-right text-zinc-400">{fmtInt(r.reserve)}</td>
                      <td className="num py-2 text-right">
                        {r.hasClaim ? <span className="text-orange-300" title="Открытая финансовая претензия">⚠ {fmtInt(r.reviews)}</span> : <span className="text-zinc-400">{fmtInt(r.reviews)}</span>}
                      </td>
                      <td className="py-2 text-right">
                        <a
                          className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                          href={r.url ? `https://www.bestchange.ru${r.url}` : `https://www.bestchange.ru/${r.slug}-exchanger.html`}
                          target="_blank"
                          rel="noreferrer"
                          title="Перейти на сайт обменника (через BestChange)"
                        >
                          сайт →
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
