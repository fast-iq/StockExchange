import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { apiPost, getServerUrl, getToken, isNativeShell, setServerUrl, setToken } from "../api.js";
import type { SettingsResp } from "../api.js";
import { usePoll } from "../hooks.js";
import type { StatusResp } from "../api.js";
import { fmtTime } from "../fmt.js";
import { PositionCard } from "./PositionCard.js";

type TgState = { saving: boolean; msg: string | null; err: boolean };

function TelegramCard({ settings, reload }: { settings: SettingsResp | null; reload: () => void }) {
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState(settings?.telegram.chatId ?? "");
  const [st, setSt] = useState<TgState>({ saving: false, msg: null, err: false });
  const tg = settings?.telegram;

  async function save(): Promise<boolean> {
    setSt({ saving: true, msg: null, err: false });
    try {
      const body: Record<string, unknown> = { telegram: { chatId } };
      if (botToken.trim() !== "") body.telegram = { ...(body.telegram as object), botToken: botToken.trim() };
      await apiPost("/api/settings", body);
      setBotToken("");
      setSt({ saving: false, msg: "Сохранено.", err: false });
      reload();
      return true;
    } catch (e) {
      setSt({ saving: false, msg: e instanceof Error ? e.message : String(e), err: true });
      return false;
    }
  }

  async function test() {
    if (!(await save())) return;
    setSt((s) => ({ ...s, saving: true }));
    try {
      const res = await apiPost<{ ok: boolean; error?: string }>("/api/settings/telegram-test");
      setSt({ saving: false, msg: res.ok ? "Проверка: сообщение отправлено ✓" : `Ошибка: ${res.error}`, err: !res.ok });
    } catch (e) {
      setSt({ saving: false, msg: e instanceof Error ? e.message : String(e), err: true });
    }
  }

  const input = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-emerald-500";
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="mb-2 font-semibold">Telegram-оповещения</h2>
      <p className="mb-3 text-sm text-zinc-400">
        Токен бота от @BotFather и chat_id канала/чата.{" "}
        {tg?.botTokenSet ? (
          <span className="text-emerald-300">Бот настроен ({tg.botTokenMask}{tg.fromEnv ? ", из переменных окружения" : ""}).</span>
        ) : (
          <span className="text-zinc-500">Бот ещё не настроен.</span>
        )}
      </p>
      <div className="grid gap-2">
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={tg ? (settings?.alerts?.enabled ?? true) : true}
            onChange={async (e) => {
              try { await apiPost("/api/settings", { alerts: { enabled: e.target.checked } }); reload(); } catch { /* ignore */ }
            }}
            className="h-4 w-4 accent-emerald-500"
          />
          Оповещать в Telegram при смене вердикта (не чаще раза в 30 минут)
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={settings?.watchdog?.enabled ?? true}
            onChange={async (e) => {
              try { await apiPost("/api/settings", { watchdog: { enabled: e.target.checked } }); reload(); } catch { /* ignore */ }
            }}
            className="h-4 w-4 accent-emerald-500"
          />
          Следить за молчанием коллекторов (оповестить и напоминать раз в 6 часов)
        </label>
        <input
          type="password"
          value={botToken}
          onChange={(e) => { setBotToken(e.target.value); setSt({ ...st, msg: null }); }}
          placeholder={tg?.botTokenSet ? "новый токен (оставьте пустым, чтобы не менять)" : "123456:ABC-DEF…"}
          className={input}
        />
        <input
          value={chatId}
          onChange={(e) => { setChatId(e.target.value); setSt({ ...st, msg: null }); }}
          placeholder="chat_id: число или @имя_канала"
          className={input}
        />
        <div className="flex gap-2">
          <button
            onClick={() => void save()}
            disabled={st.saving}
            className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            Сохранить
          </button>
          <button
            onClick={() => void test()}
            disabled={st.saving}
            className="rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
          >
            Проверить
          </button>
        </div>
        {st.msg && <div className={`text-sm ${st.err ? "text-orange-300" : "text-emerald-300"}`}>{st.msg}</div>}
      </div>
    </div>
  );
}

const APK_URL = "https://github.com/fast-iq/StockExchange/releases/latest/download/StockExchange.apk";

function AppCard() {
  const [url, setUrl] = useState(getServerUrl());
  const [saved, setSaved] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (canvas.current) void QRCode.toCanvas(canvas.current, APK_URL, { width: 148, margin: 1, color: { dark: "#e4e4e7", light: "#09090b" } });
  }, []);
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="mb-2 font-semibold">Android-приложение</h2>
      <div className="flex gap-4">
        <canvas ref={canvas} className="h-[148px] w-[148px] shrink-0 rounded-lg" />
        <div className="text-sm text-zinc-400">
          <p>Наведите камеру на QR — скачается APK (GitHub Release). В приложении укажите адрес сервера ниже и токен доступа.</p>
          <a className="mt-2 inline-block break-all text-emerald-300 hover:underline" href={APK_URL}>{APK_URL}</a>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={url}
          onChange={(e) => { setUrl(e.target.value); setSaved(false); }}
          placeholder="адрес сервера, напр. http://192.168.1.10:8082"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-emerald-500"
        />
        <button
          onClick={() => { setServerUrl(url); setSaved(true); }}
          className="rounded-lg bg-emerald-500/20 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/30"
        >
          Сохранить
        </button>
      </div>
      <div className="mt-1.5 text-xs text-zinc-600">
        {isNativeShell() ? "Используется этим приложением для обращения к серверу." : "Нужно только в мобильном приложении; в браузере используется адрес сайта."}
        {saved && <span className="ml-2 text-emerald-300">Сохранено.</span>}
      </div>
    </div>
  );
}

export default function Settings() {
  const [token, setLocal] = useState(getToken());
  const [saved, setSaved] = useState(false);
  const status = usePoll<StatusResp>("/api/status", 60_000);
  const settings = usePoll<SettingsResp>("/api/settings", 300_000);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <TelegramCard settings={settings.data} reload={settings.refetch} />
      <PositionCard settings={settings.data} reload={settings.refetch} />
      <AppCard />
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
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 md:col-span-2">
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
