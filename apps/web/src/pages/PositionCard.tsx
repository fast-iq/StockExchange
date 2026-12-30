import { useEffect, useState } from "react";
import { apiPost } from "../api.js";
import type { SettingsResp } from "../api.js";

/** Позиция и цели: объём, цена закупки, тейк-профит %, лимитка «продать не ниже». */
export function PositionCard({ settings, reload }: { settings: SettingsResp | null; reload: () => void }) {
  const [amount, setAmount] = useState("");
  const [buyRate, setBuyRate] = useState("");
  const [tpPct, setTpPct] = useState("");
  const [sellAbove, setSellAbove] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!settings || loaded) return;
    setAmount(settings.position?.amount?.toString() ?? "");
    setBuyRate(settings.position?.buyRate?.toString() ?? "");
    setTpPct(settings.position?.tpPct?.toString() ?? "");
    setSellAbove(settings.limit?.sellAbove?.toString() ?? "");
    setLoaded(true);
  }, [settings, loaded]);

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-emerald-500";
  const num = (v: string): number | null => {
    const t = v.trim().replace(",", ".");
    if (t === "") return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };

  async function save() {
    setMsg(null);
    try {
      await apiPost("/api/settings", {
        position: { amount: num(amount), buyRate: num(buyRate), tpPct: num(tpPct) },
        limit: { sellAbove: num(sellAbove) },
      });
      setMsg("Сохранено.");
      reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="mb-2 font-semibold">Позиция и цели</h2>
      <p className="mb-3 text-sm text-zinc-400">
        Личные числа для карточки PnL и целевых алертов. Хранятся только на сервере, никуда не отправляются.
      </p>
      <div className="grid gap-2">
        <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="объём ZEC (напр. 2.5)" className={input} />
        <input value={buyRate} onChange={(e) => setBuyRate(e.target.value)} placeholder="цена закупки, ₽ за 1 ZEC" className={input} />
        <input value={tpPct} onChange={(e) => setTpPct(e.target.value)} placeholder="алерт при прибыли ≥, % (напр. 20)" className={input} />
        <input value={sellAbove} onChange={(e) => setSellAbove(e.target.value)} placeholder="алерт при курсе вывода ≥, ₽/ZEC (напр. 80000)" className={input} />
        <button onClick={() => void save()} className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/30">
          Сохранить
        </button>
        {msg && <div className="text-sm text-emerald-300">{msg}</div>}
      </div>
    </div>
  );
}
