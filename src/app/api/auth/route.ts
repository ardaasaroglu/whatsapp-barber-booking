import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, isLoginConfigured, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MINUTES, pinMatches, SESSION_MAX_AGE, sessionToken } from "@/server/auth";
import { getRepo } from "@/server/config";
import { readJson } from "@/server/http";

/** POST { pin } → sets the 365-day session cookie. 5 wrong PINs within an hour lock sign-in. */
export async function POST(request: NextRequest) {
  if (!isLoginConfigured()) return Response.json({ ok: false, code: "NOT_CONFIGURED" }, { status: 500 });

  const repo = await getRepo();
  const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60_000).toISOString();
  if ((await repo.countLoginFailures(since)) >= LOGIN_MAX_FAILURES) {
    return Response.json({ ok: false, code: "LOCKED" }, { status: 429 });
  }

  const body = await readJson(request);
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (!pinMatches(pin)) {
    await repo.recordLoginFailure();
    return Response.json({ ok: false, code: "WRONG_PIN" }, { status: 401 });
  }

  await repo.clearLoginFailures();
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
