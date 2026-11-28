import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, isLoginConfigured, pinMatches, SESSION_MAX_AGE, sessionToken } from "@/server/auth";
import { getRepo } from "@/server/config";
import { readJson } from "@/server/http";
import { safeLog } from "@/server/log";
import { clearSignInTries, clientAddress, reserveSignInTry } from "@/server/rate-limits";

/**
 * POST { pin } → sets the 365-day session cookie. Every try is counted before the PIN is looked
 * at: 5 an hour per client and 200 a day for everyone together (see rate-limits.ts).
 */
export async function POST(request: NextRequest) {
  if (!isLoginConfigured()) return Response.json({ ok: false, code: "NOT_CONFIGURED" }, { status: 500 });

  const repo = await getRepo();
  const client = clientAddress(request.headers);
  const now = new Date();
  if (!(await reserveSignInTry(repo, client, now))) {
    return Response.json({ ok: false, code: "LOCKED" }, { status: 429 });
  }

  const body = await readJson(request);
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (!pinMatches(pin)) {
    await safeLog("signin_failed");
    return Response.json({ ok: false, code: "WRONG_PIN" }, { status: 401 });
  }

  await clearSignInTries(repo, client, now);
  // A sign-in happens once per device a year, so one in the daily report is worth a glance.
  await safeLog("signin");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE, sessionToken() ?? "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}
