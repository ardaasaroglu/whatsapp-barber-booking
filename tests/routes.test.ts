import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, istanbulDate } from "@/core/time";

/**
 * The real route handlers, end to end, against a throwaway local Postgres (PGlite).
 * Calls to Meta go to a stub that records what would have been sent.
 */
const PIN = "246810";
const APP_SECRET = "test-app-secret";
const sent: Array<Record<string, unknown>> = [];

beforeAll(() => {
  process.env.PGLITE_DIR = mkdtempSync(join(tmpdir(), "barber-routes-"));
  delete process.env.DATABASE_URL;
  process.env.BARBER_PIN = PIN;
  process.env.AUTH_SECRET = "test-auth-secret-0123456789";
  process.env.WHATSAPP_APP_SECRET = APP_SECRET;
  process.env.WHATSAPP_VERIFY_TOKEN = "verify-me";
  process.env.WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "1234567890";
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!String(url).startsWith("https://graph.facebook.com/")) throw new Error(`unexpected call to ${url}`);
    sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return Response.json({ messages: [{ id: `wamid.out.${sent.length}` }] });
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const json = (url: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const signIn = async (pin: string, ip: string) => (await import("@/app/api/auth/route")).POST(json("/api/auth", "POST", { pin }, { "x-forwarded-for": ip }));

const session = async () => {
  const { AUTH_COOKIE, sessionToken } = await import("@/server/auth");
  return { cookie: `${AUTH_COOKIE}=${sessionToken()}` };
};

const repo = async () => (await import("@/server/config")).getRepo();
const since = new Date(Date.now() - 3_600_000).toISOString();

describe("sign-in route", () => {
  it("locks a client after 5 tries, even when 12 arrive at once", async () => {
    expect((await signIn("000000", "203.0.113.10")).status).toBe(401);
    const burst = await Promise.all(Array.from({ length: 12 }, () => signIn("000000", "203.0.113.10")));
    const statuses = burst.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(4);
    expect(statuses.filter((s) => s === 429)).toHaveLength(8);
    // Locked means locked: the right PIN is not even looked at until the hour is over.
    expect(await (await signIn(PIN, "203.0.113.10")).json()).toEqual({ ok: false, code: "LOCKED" });
  });

  it("still lets the barber in from another network, with a year-long HttpOnly cookie", async () => {
    const response = await signIn(PIN, "198.51.100.20");
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("barber_auth=");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toContain("Max-Age=31536000");
  });

  it("gives a client its tries back after a correct PIN", async () => {
    for (let i = 0; i < 4; i++) expect((await signIn("111111", "192.0.2.30")).status).toBe(401);
    expect((await signIn(PIN, "192.0.2.30")).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await signIn("111111", "192.0.2.30")).status).toBe(401);
    expect((await signIn("111111", "192.0.2.30")).status).toBe(429);
  });
});

describe("schedule routes", () => {
  it("refuse every call without the session", async () => {
    const agenda = await import("@/app/api/agenda/route");
    const slots = await import("@/app/api/slots/route");
    const slot = await import("@/app/api/slots/[id]/route");
    const settings = await import("@/app/api/settings/route");
    const closures = await import("@/app/api/shop-closures/route");
    const responses = await Promise.all([
      agenda.GET(json("/api/agenda", "GET")),
      slots.POST(json("/api/slots", "POST", { action: "block", date: "2026-12-01", time: "10:00" })),
      slot.PATCH(json("/api/slots/x", "PATCH", { status: "CANCELLED" }), { params: Promise.resolve({ id: "x" }) }),
      settings.GET(json("/api/settings", "GET")),
      settings.PUT(json("/api/settings", "PUT", { openTime: "10:00", closeTime: "18:00", closedWeekdays: [0] })),
      closures.POST(json("/api/shop-closures", "POST", { date: "2026-12-01" })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
  });

  it("serve the agenda and let only one of two simultaneous bookings take a slot", async () => {
    const headers = await session();
    const agenda = await (await import("@/app/api/agenda/route")).GET(json("/api/agenda", "GET", undefined, headers));
    expect(agenda.status).toBe(200);
    expect(((await agenda.json()) as { days: unknown[] }).days).toHaveLength(14);

    const { POST } = await import("@/app/api/slots/route");
    const date = addDays(istanbulDate(new Date()), 2);
    const book = (name: string) => POST(json("/api/slots", "POST", { action: "book", date, time: "11:00", name }, headers));
    const [a, b] = await Promise.all([book("Kerem"), book("Onur")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
});

describe("webhook route", () => {
  let seq = 0;
  const payload = (from: string, content: { text: string } | { tap: string }) => {
    seq += 1;
    const id = `wamid.in.${seq}`;
    const message =
      "text" in content
        ? { from_user_id: from, id, type: "text", text: { body: content.text } }
        : { from_user_id: from, id, type: "interactive", interactive: { type: "button_reply", button_reply: { id: content.tap, title: content.tap } } };
    return {
      object: "whatsapp_business_account",
      entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", contacts: [{ profile: { name: "Test" }, user_id: from }], messages: [message] } }] }],
    };
  };
  const echo = (to: string) => {
    seq += 1;
    return {
      object: "whatsapp_business_account",
      entry: [{ id: "WABA", changes: [{ field: "smb_message_echoes", value: { message_echoes: [{ to_user_id: to, id: `wamid.echo.${seq}`, type: "text", text: { body: "Abi geliyorum" } }] } }] }],
    };
  };
  const deliver = async (body: object, signature?: string) => {
    const raw = JSON.stringify(body);
    const header = signature ?? `sha256=${createHmac("sha256", APP_SECRET).update(raw, "utf8").digest("hex")}`;
    const { POST } = await import("@/app/api/webhook/route");
    return POST(new NextRequest("http://localhost/api/webhook", { method: "POST", headers: { "x-hub-signature-256": header }, body: raw }));
  };

  it("answers Meta's handshake only with the verify token", async () => {
    const { GET } = await import("@/app/api/webhook/route");
    const ok = await GET(new NextRequest("http://localhost/api/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42"));
    expect([ok.status, await ok.text()]).toEqual([200, "42"]);
    expect((await GET(new NextRequest("http://localhost/api/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42"))).status).toBe(403);
  });

  it("refuses unsigned payloads", async () => {
    expect((await deliver(payload("US.x", { text: "randevu" }), "sha256=00")).status).toBe(401);
  });

  it("answers a customer once, even when Meta delivers the message twice", async () => {
    const body = payload("US.once", { text: "Merhaba" });
    const before = sent.length;
    expect((await deliver(body)).status).toBe(200);
    expect((await deliver(body)).status).toBe(200);
    expect(sent.length - before).toBe(1);
    expect(sent.at(-1)).toMatchObject({ recipient: "US.once", type: "interactive" });
  });

  it("counts customer messages, not the barber's own echoes", async () => {
    const count = async () => (await (await repo()).activity(since, since)).messagesIn;
    const before = await count();
    await deliver(echo("US.once"));
    expect(await count()).toBe(before);
    await deliver(payload("US.once", { text: "randevu" }));
    expect(await count()).toBe(before + 1);
  });

  it("sends at most 30 replies a month to one customer, even in a burst", async () => {
    const limited = async () => (await (await repo()).activity(since, since)).counts.wa_limited;
    const before = sent.length;
    const limitedBefore = await limited();
    const burst = await Promise.all(Array.from({ length: 40 }, () => deliver(payload("US.loud", { text: "randevu" }))));
    expect(burst.every((r) => r.status === 200)).toBe(true);
    expect(sent.length - before).toBe(30);
    expect(await limited()).toBe(limitedBefore + 1);
    await deliver(payload("US.loud", { text: "randevu" }));
    expect(sent.length - before).toBe(30);
  }, 60_000);

  it("still answers a deletion request past the cap, and deletes", async () => {
    const before = sent.length;
    await deliver(payload("US.loud", { text: "verilerimi sil" }));
    await deliver(payload("US.loud", { tap: "fgt:yes" }));
    expect(sent.length - before).toBe(2);
    expect(JSON.stringify(sent.at(-1))).toContain("Kayıtlarınız silindi");
    expect(await (await repo()).getContact("US.loud")).toBeNull();
  });
});
