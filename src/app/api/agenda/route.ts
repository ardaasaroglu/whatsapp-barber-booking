import type { NextRequest } from "next/server";
import { getAgenda } from "@/core/service";
import { isAuthed, unauthorized } from "@/server/auth";
import { getRepo } from "@/server/config";

/** GET → the next 14 days of 30-minute slots in one read, for the barber's agenda screen. */
export async function GET(request: NextRequest) {
  if (!isAuthed(request)) return unauthorized();
  const view = await getAgenda(await getRepo(), new Date());
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
