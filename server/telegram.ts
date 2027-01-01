export interface TelegramConfig { token: string; chat: string }

/** Sends one plain message. A failure is only logged, and never with the token in it. */
export async function sendTelegram({ token, chat }: TelegramConfig, text: string): Promise<void> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }), signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) console.error('Telegram refused the message:', res.status, ((await res.json().catch(() => null)) as { description?: string } | null)?.description ?? '')
  } catch (e) { console.error('Telegram not reached:', (e as Error).name) }
}
