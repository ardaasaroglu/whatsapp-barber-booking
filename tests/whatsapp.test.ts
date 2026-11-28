import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseWebhook, sendReply, toGraphBody, toGraphMessage, verifySignature } from "@/server/whatsapp";

const envelope = (field: string, value: object) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA", changes: [{ field, value: { messaging_product: "whatsapp", ...value } }] }],
});

describe("webhook parsing", () => {
  it("reads a text message with its BSUID, phone and profile name", () => {
    const events = parseWebhook(
      envelope("messages", {
        contacts: [{ profile: { name: "Ahmet" }, wa_id: "905551112233", user_id: "US.13491208655302741918" }],
        messages: [
          { from: "905551112233", from_user_id: "US.13491208655302741918", id: "wamid.1", timestamp: "1764486000", type: "text", text: { body: "Merhaba" } },
        ],
      }),
    );
    expect(events).toEqual([
      {
        kind: "message",
        messageId: "wamid.1",
        senderId: "US.13491208655302741918",
        phone: "905551112233",
        name: "Ahmet",
        content: { type: "text", text: "Merhaba" },
      },
    ]);
  });

  it("reads list and button replies", () => {
    const events = parseWebhook(
      envelope("messages", {
        messages: [
          { from_user_id: "US.1", id: "wamid.2", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "d:2026-11-30", title: "Bugün" } } },
          { from_user_id: "US.1", id: "wamid.3", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "chg", title: "Saati değiştir" } } },
        ],
      }),
    );
    expect(events.map((e) => e.kind === "message" && e.content)).toEqual([
      { type: "reply", id: "d:2026-11-30", title: "Bugün" },
      { type: "reply", id: "chg", title: "Saati değiştir" },
    ]);
  });

  it("supports username users who have no phone number", () => {
    const [event] = parseWebhook(
      envelope("messages", {
        contacts: [{ profile: { name: "Can", username: "can.b" }, user_id: "US.77" }],
        messages: [{ from_user_id: "US.77", id: "wamid.4", type: "text", text: { body: "selam" } }],
      }),
    );
    expect(event).toMatchObject({ senderId: "US.77", phone: null, name: "Can" });
    expect(toGraphBody({ senderId: "US.77", phone: null, message: { type: "text", body: "hi" } })).toMatchObject({ recipient: "US.77" });
    expect(toGraphBody({ senderId: "US.77", phone: "905551112233", message: { type: "text", body: "hi" } })).toMatchObject({ to: "905551112233" });
  });

  it("treats media as media and ignores reactions and delivery statuses", () => {
    const events = parseWebhook(
      envelope("messages", {
        messages: [
          { from_user_id: "US.1", id: "wamid.5", type: "audio", audio: { id: "media" } },
          { from_user_id: "US.1", id: "wamid.6", type: "reaction", reaction: { message_id: "wamid.x", emoji: "👍" } },
        ],
        statuses: [{ id: "wamid.out", status: "delivered", recipient_id: "905551112233" }],
      }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ content: { type: "media", mediaType: "audio" } });
  });

  it("reads coexistence echoes when the barber types in his own app", () => {
    const events = parseWebhook(
      envelope("smb_message_echoes", {
        message_echoes: [{ from: "905320000000", to: "905551112233", to_user_id: "US.1", id: "wamid.7", type: "text", text: { body: "Abi geliyorum" } }],
      }),
    );
    expect(events).toEqual([{ kind: "echo", messageId: "wamid.7", customerId: "US.1", customerPhone: "905551112233" }]);
  });

  it("ignores malformed payloads", () => {
    expect(parseWebhook(null)).toEqual([]);
    expect(parseWebhook({ entry: [{ changes: [{ field: "messages", value: { messages: [{ type: "text" }] } }] }] })).toEqual([]);
  });
});

describe("Graph API payloads", () => {
  it("clamps labels and caps a list at 10 rows", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, title: `A row title that is far too long ${i}` }));
    const body = toGraphMessage({ type: "list", body: "Pick", button: "A button label that is too long", sections: [{ title: "Section", rows }] });
    const action = (body.interactive as { action: { button: string; sections: { rows: { title: string }[] }[] } }).action;
    expect(Array.from(action.button).length).toBeLessThanOrEqual(20);
    expect(action.sections[0].rows).toHaveLength(10);
    expect(action.sections[0].rows.every((r) => Array.from(r.title).length <= 24)).toBe(true);
  });

  it("builds reply buttons", () => {
    const body = toGraphMessage({ type: "buttons", body: "Booked", buttons: [{ id: "chg", title: "Change time" }] });
    expect(body).toEqual({
      type: "interactive",
      interactive: { type: "button", body: { text: "Booked" }, action: { buttons: [{ type: "reply", reply: { id: "chg", title: "Change time" } }] } },
    });
  });
});

describe("sending", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const settings = { accessToken: "token", phoneNumberId: "123", graphVersion: "v26.0" };
  const reply = { senderId: "US.1", phone: "905551112233", message: { type: "text" as const, body: "hi" } };

  it("gives up on a hung call instead of holding the webhook open", async () => {
    // A fetch that never answers on its own: only the abort signal ends it.
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason))));
    expect(await sendReply(reply, settings, 50)).toEqual({ ok: false, error: "Meta did not answer within 0.05 s" });
  });

  it("reports Meta's own error message", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: "Invalid OAuth access token" } }, { status: 401 }));
    expect(await sendReply(reply, settings)).toEqual({ ok: false, error: "Meta answered 401: Invalid OAuth access token" });
  });
});

describe("signature check", () => {
  const secret = "app-secret";
  const raw = JSON.stringify({ hello: "dünya" });
  const sign = (body: string) => `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;

  it("accepts Meta's signature and rejects anything else", () => {
    expect(verifySignature(raw, sign(raw), secret)).toBe(true);
    expect(verifySignature(raw, sign(`${raw} `), secret)).toBe(false);
    expect(verifySignature(raw, null, secret)).toBe(false);
    expect(verifySignature(raw, sign(raw), undefined)).toBe(false);
    expect(verifySignature(raw, "sha256=abc", secret)).toBe(false);
  });
});
