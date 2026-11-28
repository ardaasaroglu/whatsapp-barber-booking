import { PGlite } from "@electric-sql/pglite";
import { expect } from "vitest";
import { handleEvent, type BotResult, type InboundEvent, type OutboundMessage } from "@/core/bot";
import { limitProblems } from "@/core/limits";
import { MemoryRepo } from "@/core/memory-repo";
import type { Repo } from "@/core/repo";
import type { Locale } from "@/core/types";
import { PgRepo } from "@/server/pg-repo";
import { migrate } from "@/server/schema";

/** Monday 30 November 2026, 10:00 in Istanbul. Sunday is the weekly day off. */
export const MON_10 = new Date("2026-11-30T07:00:00Z");
export const minutes = (at: Date, n: number) => new Date(at.getTime() + n * 60_000);

export async function pgliteRepo(): Promise<PgRepo> {
  const db = new PGlite();
  const run = async (text: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(text, params)).rows;
  await migrate(run);
  return new PgRepo(run);
}

export const repoFactories: Array<[string, () => Promise<Repo>]> = [
  ["memory", async () => new MemoryRepo()],
  ["postgres (PGlite)", pgliteRepo],
];

let seq = 0;
const customer = { senderId: "US.1001", phone: "905551112233", name: "Ahmet Yılmaz" };

export function text(body: string): InboundEvent {
  seq += 1;
  return { kind: "message", messageId: `wamid.${seq}`, ...customer, content: { type: "text", text: body } };
}

export function tap(id: string): InboundEvent {
  seq += 1;
  return { kind: "message", messageId: `wamid.${seq}`, ...customer, content: { type: "reply", id, title: id } };
}

export function media(mediaType = "audio"): InboundEvent {
  seq += 1;
  return { kind: "message", messageId: `wamid.${seq}`, ...customer, content: { type: "media", mediaType } };
}

export function echo(): InboundEvent {
  seq += 1;
  return { kind: "echo", messageId: `wamid.echo.${seq}`, customerId: customer.senderId, customerPhone: customer.phone };
}

export const CUSTOMER = customer;

/** Runs the bot and fails the test if any reply breaks a WhatsApp limit. */
export async function send(repo: Repo, event: InboundEvent, now = MON_10, locale: Locale = "tr"): Promise<BotResult> {
  const result = await handleEvent(repo, event, { locale, now });
  for (const reply of result.replies) expect(limitProblems(reply.message)).toEqual([]);
  return result;
}

export function only(result: BotResult): OutboundMessage {
  expect(result.outcome).toBe("replied");
  expect(result.replies).toHaveLength(1);
  return result.replies[0].message;
}

export function rowsOf(message: OutboundMessage) {
  if (message.type !== "list") throw new Error(`expected a list message, got ${message.type}`);
  return message.sections.flatMap((s) => s.rows);
}

export function buttonsOf(message: OutboundMessage) {
  if (message.type !== "buttons") throw new Error(`expected a buttons message, got ${message.type}`);
  return message.buttons;
}
