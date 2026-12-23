export interface TelegramSendResult {
  ok: boolean;
  description?: string;
}

/** Minimal Bot API client (no deps). Never logs or returns the token. */
export async function tgSendMessage(botToken: string, chatId: string, text: string): Promise<TelegramSendResult> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    return { ok: body?.ok === true, description: body?.description };
  } catch (e) {
    return { ok: false, description: e instanceof Error ? e.message : String(e) };
  }
}
