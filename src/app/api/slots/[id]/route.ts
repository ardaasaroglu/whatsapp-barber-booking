import type { NextRequest } from "next/server";
import { cancelAppointment } from "@/core/service";
import { isAuthed, unauthorized } from "@/server/auth";
import { config, getRepo } from "@/server/config";
import { respond } from "@/server/http";

/** PATCH → cancels a booking or reopens a closed slot (status = CANCELLED). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isAuthed(request)) return unauthorized();
  const { id } = await context.params;
  return respond(await cancelAppointment(await getRepo(), id, config.locale));
}
