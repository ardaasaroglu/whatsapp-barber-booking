import type { NextRequest } from "next/server";
import { updateSettings } from "@/core/service";
import { isAuthed, unauthorized } from "@/server/auth";
import { config, getRepo } from "@/server/config";
import { readJson, respond } from "@/server/http";

/** GET → { openTime, closeTime, closedWeekdays } */
export async function GET(request: NextRequest) {
  if (!isAuthed(request)) return unauthorized();
  const settings = await (await getRepo()).getSettings();
  return Response.json(settings, { headers: { "Cache-Control": "no-store" } });
}

/** PUT { openTime, closeTime, closedWeekdays } → saves the routine week. */
export async function PUT(request: NextRequest) {
  if (!isAuthed(request)) return unauthorized();
  return respond(await updateSettings(await getRepo(), await readJson(request), config.locale));
}
