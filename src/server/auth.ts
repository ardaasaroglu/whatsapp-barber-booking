import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * One user, one PIN. The PIN is typed once inside the installed app, which then keeps a
 * 365-day HttpOnly cookie. (A magic link opened in Safari would not carry over: iOS gives
 * Home Screen apps their own cookie jar.)
 *
 * Production rules: the PIN must be 6+ digits and AUTH_SECRET 16+ characters, or sign-in stays
 * off. 5 wrong PINs within an hour lock sign-in until the oldest of them is an hour old;
 * a correct PIN clears the count. That caps guessing at 5 tries an hour: a 6-digit PIN would
 * take about 11 years on average. (5 tries per 5 minutes would allow 60 an hour.)
 */
export const AUTH_COOKIE = "barber_auth";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 365;
export const LOGIN_WINDOW_MINUTES = 60;
export const LOGIN_MAX_FAILURES = 5;
export const MIN_PIN_LENGTH = 6;
export const MIN_SECRET_LENGTH = 16;

function credentials(): { pin: string; secret: string } | null {
  const pin = process.env.BARBER_PIN?.trim() ?? "";
  const secret = process.env.AUTH_SECRET?.trim() ?? "";
  if (process.env.NODE_ENV === "production") {
    const pinOk = /^\d+$/.test(pin) && pin.length >= MIN_PIN_LENGTH;
    return pinOk && secret.length >= MIN_SECRET_LENGTH ? { pin, secret } : null;
  }
  // Local development works out of the box with PIN 1234.
  return { pin: pin || "1234", secret: secret || "local-development-secret" };
}

const sha256 = (text: string) => createHash("sha256").update(text).digest();

/** Constant-time comparison of two strings of any length. */
export const safeEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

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
