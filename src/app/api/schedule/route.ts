import type { NextRequest } from "next/server";
import { getSchedule } from "@/core/service";
import { isAuthed, unauthorized } from "@/server/auth";
import { getRepo } from "@/server/config";

/** GET ?date=YYYY-MM-DD → settings, closure state, the day's 30-minute slots and the 14-day strip. */
export async function GET(request: NextRequest) {
  if (!isAuthed(request)) return unauthorized();
  const view = await getSchedule(await getRepo(), request.nextUrl.searchParams.get("date"), new Date());
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
