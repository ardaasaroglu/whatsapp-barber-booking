import type { NextRequest } from "next/server";
import { handleEvent } from "@/core/bot";
import { config, getRepo } from "@/server/config";
import { errorText, safeLog } from "@/server/log";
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
      const result = await handleEvent(repo, event, { locale: config.locale });
      for (const reply of result.replies) {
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
