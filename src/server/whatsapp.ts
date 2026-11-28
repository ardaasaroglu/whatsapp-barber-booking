import { createHmac, timingSafeEqual } from "node:crypto";
import type { BotReply, InboundEvent, MessageContent, OutboundMessage } from "@/core/bot";
import { clamp, WA_LIMITS } from "@/core/limits";
import { OUTBOUND_TIMEOUT_MS, outboundError } from "./http";

/**
 * Meta WhatsApp Cloud API adapter: webhook parsing, signature check and sending.
 * Payload shapes follow Meta's docs as of Nov 2026, including business-scoped user IDs (BSUID):
 * every inbound message carries `from_user_id`, while `from` (the phone number) can be missing
 * for users who adopted a WhatsApp username.
 */

const MEDIA_TYPES = new Set(["audio", "voice", "image", "video", "document", "sticker", "location", "contacts"]);

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const digits = (v: string | null) => (v ? v.replace(/\D/g, "") || null : null);

/** Verifies X-Hub-Signature-256 (HMAC SHA-256 of the raw body with the app secret). */
export function verifySignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const received = Buffer.from(header.slice("sha256=".length), "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function contentOf(m: Json): MessageContent | null {
  const type = str(m.type);
  if (type === "text") return { type: "text", text: str(obj(m.text).body) ?? "" };
  if (type === "interactive") {
    const i = obj(m.interactive);
    const reply = obj(i.type === "list_reply" ? i.list_reply : i.type === "button_reply" ? i.button_reply : null);
    const id = str(reply.id);
    return id ? { type: "reply", id, title: str(reply.title) ?? "" } : null;
  }
  if (type === "button") return { type: "text", text: str(obj(m.button).text) ?? "" };
  if (type && MEDIA_TYPES.has(type)) return { type: "media", mediaType: type };
  // reaction, edit, revoke, system, unsupported: nothing for the bot to do.
  return null;
}

/** Turns a webhook payload into bot events. Delivery statuses and unknown changes are ignored. */
export function parseWebhook(payload: unknown): InboundEvent[] {
  const events: InboundEvent[] = [];
  for (const entry of arr(obj(payload).entry)) {
    for (const rawChange of arr(obj(entry).changes)) {
      const change = obj(rawChange);
      const value = obj(change.value);

      if (change.field === "messages") {
        const contacts = arr(value.contacts).map(obj);
        for (const rawMessage of arr(value.messages)) {
          const m = obj(rawMessage);
          const messageId = str(m.id);
          const senderId = str(m.from_user_id) ?? str(m.from);
          const content = contentOf(m);
          if (!messageId || !senderId || !content) continue;
          const contact =
            contacts.find((c) => (str(m.from_user_id) && c.user_id === m.from_user_id) || (str(m.from) && c.wa_id === m.from)) ??
            contacts[0] ??
            {};
          events.push({
            kind: "message",
            messageId,
            senderId,
            phone: digits(str(m.from) ?? str(contact.wa_id)),
            name: str(obj(contact.profile).name),
            content,
          });
        }
      }

      if (change.field === "smb_message_echoes") {
        for (const rawEcho of arr(value.message_echoes)) {
          const e = obj(rawEcho);
          const messageId = str(e.id);
          if (!messageId) continue;
          events.push({ kind: "echo", messageId, customerId: str(e.to_user_id), customerPhone: digits(str(e.to)) });
        }
      }
    }
  }
  return events;
}

/** Bot message → Graph API body, clamped to Meta's limits so a send never fails on length. */
export function toGraphMessage(message: OutboundMessage): Json {
  if (message.type === "text") {
    return { type: "text", text: { body: clamp(message.body, WA_LIMITS.textBody), preview_url: false } };
  }
  if (message.type === "buttons") {
    return {
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: clamp(message.body, WA_LIMITS.buttonBody) },
        ...(message.footer ? { footer: { text: clamp(message.footer, WA_LIMITS.footer) } } : {}),
        action: {
          buttons: message.buttons.slice(0, WA_LIMITS.buttons).map((b) => ({
            type: "reply",
            reply: { id: clamp(b.id, WA_LIMITS.buttonId), title: clamp(b.title, WA_LIMITS.buttonTitle) },
          })),
        },
      },
    };
  }
  let budget: number = WA_LIMITS.rows;
  const sections = message.sections.slice(0, WA_LIMITS.sections).map((s) => {
    const rows = s.rows.slice(0, Math.max(0, budget));
    budget -= rows.length;
    return {
      title: clamp(s.title, WA_LIMITS.sectionTitle),
      rows: rows.map((r) => ({
        id: clamp(r.id, WA_LIMITS.rowId),
        title: clamp(r.title, WA_LIMITS.rowTitle),
        ...(r.description ? { description: clamp(r.description, WA_LIMITS.rowDescription) } : {}),
      })),
    };
  });
  return {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: clamp(message.body, WA_LIMITS.listBody) },
      ...(message.footer ? { footer: { text: clamp(message.footer, WA_LIMITS.footer) } } : {}),
      action: { button: clamp(message.button, WA_LIMITS.listButton), sections: sections.filter((s) => s.rows.length) },
    },
  };
}

/** Phone number when we have one; otherwise the BSUID through `recipient` (supported since July 2026). */
export function toGraphBody(reply: BotReply): Json {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...(reply.phone ? { to: reply.phone } : { recipient: reply.senderId }),
    ...toGraphMessage(reply.message),
  };
}

export type SendResult = { ok: true } | { ok: false; error: string };

export async function sendReply(
  reply: BotReply,
  settings: { accessToken?: string; phoneNumberId?: string; graphVersion: string },
  timeoutMs = OUTBOUND_TIMEOUT_MS,
): Promise<SendResult> {
  if (!settings.accessToken || !settings.phoneNumberId) {
    console.warn("[whatsapp] WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID missing; reply not sent");
    return { ok: false, error: "WhatsApp is not configured" };
  }
  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/${settings.graphVersion}/${settings.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(toGraphBody(reply)),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    console.error("[whatsapp] send failed", error);
    return { ok: false, error: outboundError("Meta", error, timeoutMs) };
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("[whatsapp] send failed", response.status, body);
    // Meta's error message says what broke (an expired token, a closed 24-hour window...).
    let reason = "";
    try {
      reason = String((JSON.parse(body) as { error?: { message?: unknown } }).error?.message ?? "");
    } catch {
      reason = body;
    }
    return { ok: false, error: `Meta answered ${response.status}${reason ? `: ${reason}` : ""}`.slice(0, 240) };
  }
  return { ok: true };
}
