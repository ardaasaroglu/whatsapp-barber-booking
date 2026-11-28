import { OUTBOUND_TIMEOUT_MS } from "./http";

/**
 * Alerts go to a Telegram chat: free, instant on a phone, and no extra account if you already
 * have a bot. Without TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID the alert is only logged.
 */
export async function sendAlert(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    console.error("[alert]", text);
    return false;
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
    });
    if (!response.ok) console.error("[alert] Telegram answered", response.status);
    return response.ok;
  } catch (error) {
    console.error("[alert] Telegram unreachable", error);
    return false;
  }
}
