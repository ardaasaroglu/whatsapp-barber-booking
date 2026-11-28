import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * One user, one PIN. The PIN is typed once inside the installed app, which then keeps a
 * 365-day HttpOnly cookie. (A magic link opened in Safari would not carry over: iOS gives
 * Home Screen apps their own cookie jar.)
 */
export const AUTH_COOKIE = "barber_auth";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 365;
export const LOGIN_WINDOW_MINUTES = 15;
export const LOGIN_MAX_FAILURES = 10;

function credentials(): { pin: string; secret: string } | null {
  const pin = process.env.BARBER_PIN?.trim();
  const secret = process.env.AUTH_SECRET?.trim();
  if (pin && secret) return { pin, secret };
  // Local development works out of the box with PIN 1234.
  if (process.env.NODE_ENV !== "production") return { pin: pin || "1234", secret: secret || "local-development-secret" };
  return null;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest();
const safeEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

export function isLoginConfigured(): boolean {
  return credentials() !== null;
}

/** Changing BARBER_PIN or AUTH_SECRET signs every device out. */
export function sessionToken(): string | null {
  const c = credentials();
  return c ? sha256(`${c.secret}:${c.pin}`).toString("hex") : null;
}

export function pinMatches(input: string): boolean {
  const c = credentials();
  return c !== null && safeEqual(input, c.pin);
}

export function isAuthed(request: NextRequest): boolean {
  const token = sessionToken();
  const cookie = request.cookies.get(AUTH_COOKIE)?.value;
  return token !== null && cookie !== undefined && safeEqual(cookie, token);
}

export function unauthorized(): Response {
  return Response.json({ ok: false, code: "AUTH" }, { status: 401 });
}
