import { useEffect, useState } from "react";
import { api, type EffectiveResp } from "./api.js";
import { fmtUsd } from "./fmt.js";
import Dashboard from "./pages/Dashboard.js";
import Charts from "./pages/Charts.js";
import Withdraw from "./pages/Withdraw.js";
import Season from "./pages/Season.js";
import Settings from "./pages/Settings.js";

const TABS = [
  { id: "overview", label: "Обзор", el: <Dashboard /> },
  { id: "charts", label: "Графики", el: <Charts /> },
  { id: "withdraw", label: "Вывод", el: <Withdraw /> },
  { id: "season", label: "Сезон", el: <Season /> },
  { id: "settings", label: "Настройки", el: <Settings /> },
] as const;

function useHashRoute(): [string, (r: string) => void] {
  const [route, setRoute] = useState(() => location.hash.slice(1) || "overview");
  useEffect(() => {
    const on = () => setRoute(location.hash.slice(1) || "overview");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return [route, (r: string) => (location.hash = r)];
}

export default function App() {
  const [route, go] = useHashRoute();
  const [meta, setMeta] = useState<{ version: string } | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    void api<{ version: string }>("/api/meta").then(setMeta).catch(() => setMeta({ version: __APP_VERSION__ }));
    const tick = () => void api<EffectiveResp>("/api/effective").then((d) => setPrice(d.zecUsdt)).catch(() => undefined);
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  const tab = TABS.find((t) => t.id === route) ?? TABS[0];
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-2 font-semibold">
            <span>⚡</span>
            <span>StockExchange</span>
            {meta && <span className="text-xs text-zinc-500">v{meta.version}</span>}
          </div>
          <nav className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => go(t.id)}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${
                  tab.id === t.id ? "bg-emerald-500/15 text-emerald-300" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="num ml-auto text-sm text-zinc-400">
            ZEC <span className="font-semibold text-emerald-300">{fmtUsd(price)}</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{tab.el}</main>
    </div>
  );
}
