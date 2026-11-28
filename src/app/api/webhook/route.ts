import type { NextRequest } from "next/server";
import { handleEvent, isDeletionRequest } from "@/core/bot";
import { config, getRepo } from "@/server/config";
import { errorText, safeLog } from "@/server/log";
import { replyLimit, repliesLeft, takeReply } from "@/server/rate-limits";
import { parseWebhook, sendReply, verifySignature } from "@/server/whatsapp";

/** Meta's one-time webhook verification handshake. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const token = config.whatsapp.verifyToken;
  if (token && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === token) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

/**
 * Incoming WhatsApp messages and coexistence echoes. Always answers 200 once the signature is
 * valid: a failed event is logged, not retried, because each message is processed at most once.
 * A customer who has used up this month's bot replies is left to the barber (rate-limits.ts).
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), config.whatsapp.appSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const repo = await getRepo();
  for (const event of parseWebhook(payload)) {
    try {
      const budget = event.kind === "message" ? replyLimit(event.senderId, new Date(), isDeletionRequest(event, config.locale)) : null;
      if (budget && !(await repliesLeft(repo, budget))) {
        // Recorded and counted, so it still shows in the daily report, but the bot stays out of it.
        if (await repo.markMessageProcessed(event.messageId, "message")) await takeReply(repo, budget);
        console.info(`[bot] ${event.kind} ${event.messageId} → over the monthly reply cap`);
        continue;
      }
      const result = await handleEvent(repo, event, { locale: config.locale });
      for (const reply of result.replies) {
        if (budget && !(await takeReply(repo, budget))) continue; // a burst raced past the check above
        const sent = await sendReply(reply, config.whatsapp);
        await safeLog(sent.ok ? "wa_sent" : "wa_failed", sent.ok ? undefined : sent.error);
      }
      console.info(`[bot] ${event.kind} ${event.messageId} → ${result.outcome}`);
    } catch (error) {
      console.error(`[bot] ${event.kind} ${event.messageId} failed`, error);
      await safeLog("error", `webhook ${event.kind}: ${errorText(error)}`);
    }
  }
  return new Response("OK", { status: 200 });
}
