import { useState } from "react";
import { usePoll } from "../hooks.js";
import type { WithdrawResp } from "../api.js";
import { fmtRub, fmtInt, fmtTime } from "../fmt.js";

const PAGE_LABELS: Record<string, string> = {
  "zec-card": "ZEC → карта",
  "usdt-trc20-card": "USDT (TRC20) → карта",
  "usdt-trc20-sbp": "USDT (TRC20) → СБП",
};

export default function Withdraw() {
  const { data, error } = usePoll<WithdrawResp>("/api/withdraw/latest", 60_000);
  const keys = data ? Object.keys(data) : Object.keys(PAGE_LABELS);
  const [tab, setTab] = useState<string>("zec-card");
  const page = data?.[tab];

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
              {PAGE_LABELS[k] ?? k}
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
                  <th className="py-2 pr-3 text-right">Курс</th>
                  <th className="py-2 pr-3 text-right">Лимит от/до</th>
                  <th className="py-2 pr-3 text-right">Резерв ₽</th>
                  <th className="py-2 text-right">Отзывы</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r, i) => (
                  <tr key={r.slug + i} className={`border-b border-zinc-800/50 ${i === 0 ? "bg-emerald-500/5" : ""}`}>
                    <td className="py-2 pr-3 text-zinc-500">{i + 1}</td>
                    <td className="py-2 pr-3">
                      <a className="text-zinc-200 hover:text-emerald-300" href={`https://www.bestchange.ru/${r.slug}-exchanger.html`} target="_blank" rel="noreferrer">
                        {r.changer}
                      </a>
                    </td>
                    <td className={`num py-2 pr-3 text-right font-medium ${i === 0 ? "text-emerald-300" : ""}`}>{fmtRub(r.rate)}</td>
                    <td className="num py-2 pr-3 text-right text-zinc-400">{r.fromMin ?? "—"} / {r.fromMax ?? "—"}</td>
                    <td className="num py-2 pr-3 text-right text-zinc-400">{fmtInt(r.reserve)}</td>
                    <td className="num py-2 text-right">
                      {r.hasClaim ? <span className="text-orange-300" title="Открытая финансовая претензия">⚠ {fmtInt(r.reviews)}</span> : <span className="text-zinc-400">{fmtInt(r.reviews)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
