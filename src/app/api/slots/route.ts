import type { NextRequest } from "next/server";
import { addBooking, blockRange, blockSlot } from "@/core/service";
import { isAuthed, unauthorized } from "@/server/auth";
import { config, getRepo } from "@/server/config";
import { readJson, respond } from "@/server/http";

/**
 * POST { action: "book", date, time, name? }   manual booking (phone call, walk-in)
 * POST { action: "block", date, time }          close one slot
 * POST { action: "blockRange", date, from, to } close [from, to); 409 if a customer is booked inside
 */
export async function POST(request: NextRequest) {
  if (!isAuthed(request)) return unauthorized();
  const body = await readJson(request);
  const repo = await getRepo();
  const now = new Date();

  if (body.action === "book") return respond(await addBooking(repo, { date: body.date, time: body.time, name: body.name }, now, config.locale));
  if (body.action === "block") return respond(await blockSlot(repo, { date: body.date, time: body.time }, now, config.locale));
  if (body.action === "blockRange") {
    return respond(await blockRange(repo, { date: body.date, from: body.from, to: body.to }, now, config.locale));
  }
  return Response.json({ ok: false, code: "INVALID", message: "Unknown action" }, { status: 400 });
}
