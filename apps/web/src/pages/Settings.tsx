import { useState } from "react";
import { getToken, setToken } from "../api.js";
import { usePoll } from "../hooks.js";
import type { StatusResp } from "../api.js";
import { fmtTime } from "../fmt.js";

export default function Settings() {
  const [token, setLocal] = useState(getToken());
  const [saved, setSaved] = useState(false);
  const status = usePoll<StatusResp>("/api/status", 60_000);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="mb-2 font-semibold">Токен доступа</h2>
        <p className="mb-3 text-sm text-zinc-400">
          ADMIN_TOKEN сервера (заголовок <code className="text-zinc-300">x-auth-token</code>). Хранится только в этом браузере.
        </p>
        <div className="flex gap-2">
          <input
            type="password"
            value={token}
            onChange={(e) => { setLocal(e.target.value); setSaved(false); }}
            placeholder="openssl rand -hex 24"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-emerald-500"
          />
          <button
            onClick={() => { setToken(token); setSaved(true); }}
            className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/30"
          >
            Сохранить
          </button>
        </div>
        {saved && <div className="mt-2 text-sm text-emerald-300">Сохранено.</div>}
      </div>
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="mb-2 font-semibold">Состояние коллекторов</h2>
        <div className="space-y-1.5 text-sm">
          {(status.data?.collectors ?? []).map((c) => (
            <div key={c.name} className="flex items-baseline justify-between gap-2 border-t border-zinc-800/60 pt-1.5">
              <span>{c.name}</span>
              {c.last_error ? (
                <span className="text-right text-xs text-orange-300">{c.last_error}</span>
              ) : (
                <span className="text-zinc-500">ок · {fmtTime(c.last_ok_ts)}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
