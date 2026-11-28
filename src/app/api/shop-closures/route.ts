import type { NextRequest } from "next/server";
import { toggleClosure } from "@/core/service";
import { isAuthed, unauthorized } from "@/server/auth";
import { config, getRepo } from "@/server/config";
import { readJson, respond } from "@/server/http";

/** POST { date } → toggles a full-day closure. Existing bookings stay; WhatsApp stops offering the day. */
export async function POST(request: NextRequest) {
  if (!isAuthed(request)) return unauthorized();
  const body = await readJson(request);
  return respond(await toggleClosure(await getRepo(), body.date, config.locale));
}
