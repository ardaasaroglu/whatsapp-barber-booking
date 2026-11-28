import { createHmac } from "node:crypto";
import type { Repo } from "@/core/repo";
import { addDays, istanbulDate, toIso } from "@/core/time";

/**
 * Rate limits, as atomic counters in the database (Repo.hit). A try is counted before it is
 * checked, so a burst of parallel requests cannot all slip in on an old count.
 *
 * Sign-in: 5 tries an hour per client, and 200 a day for all clients together. The per-client
 * cap means one person can no longer lock everyone out; the daily cap bounds an attacker who
 * spreads tries over many addresses. Phones already signed in never meet either: they keep
 * their cookie.
 *
 * Bot replies: 30 per customer per calendar month, about ten bookings' worth. Past the cap the
 * bot stays out of that chat and the barber answers it in his WhatsApp app. Deletion requests
 * have their own 5 a month, so the privacy notice's promise holds even past the cap. One number
 * can then use at most 35 of Meta's 1,000 free messages a month.
 */
export const SIGNIN_TRIES_PER_HOUR = 5;
export const SIGNIN_TRIES_PER_DAY = 200;
export const REPLIES_PER_MONTH = 30;
export const DELETION_REPLIES_PER_MONTH = 5;

export interface Limit {
  key: string;
  expiresAt: string;
  max: number;
}

const HOUR_MS = 3_600_000;

/** Counter keys never hold an address or a phone number: only a keyed hash of it. */
function pseudonym(value: string): string {
  const secret = process.env.AUTH_SECRET?.trim() || "local-development-secret";
  return createHmac("sha256", secret).update(value).digest("base64url").slice(0, 22);
}

function firstOfNextMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
}

export function signInLimits(client: string, now: Date): { client: Limit; all: Limit } {
  const day = istanbulDate(now);
  return {
    client: {
      key: `signin:${pseudonym(client)}:${now.toISOString().slice(0, 13)}`,
      expiresAt: new Date((Math.floor(now.getTime() / HOUR_MS) + 1) * HOUR_MS).toISOString(),
      max: SIGNIN_TRIES_PER_HOUR,
    },
    all: { key: `signin:all:${day}`, expiresAt: toIso(addDays(day, 1), "00:00"), max: SIGNIN_TRIES_PER_DAY },
  };
}

/** Counts this sign-in try. False means locked: do not even look at the PIN. */
export async function reserveSignInTry(repo: Repo, client: string, now: Date): Promise<boolean> {
  const { client: own, all } = signInLimits(client, now);
  if ((await repo.hit(own.key, own.expiresAt)) > own.max) return false;
  // Only tries that pass the client's own cap count toward the shared daily cap, so one blocked
  // client hammering away cannot use it up for everyone.
  return (await repo.hit(all.key, all.expiresAt)) <= all.max;
}

/** A correct PIN gives the client its hourly tries back. */
export async function clearSignInTries(repo: Repo, client: string, now: Date): Promise<void> {
  await repo.clearHits(signInLimits(client, now).client.key);
}

/** The customer's reply budget for this calendar month (Istanbul), or their separate one for deletion requests. */
export function replyLimit(senderId: string, now: Date, deletion = false): Limit {
  const month = istanbulDate(now).slice(0, 7);
  return {
    key: `${deletion ? "erase" : "reply"}:${pseudonym(senderId)}:${month}`,
    expiresAt: toIso(firstOfNextMonth(month), "00:00"),
    max: deletion ? DELETION_REPLIES_PER_MONTH : REPLIES_PER_MONTH,
  };
}

/** Takes one reply from the budget. The first time it runs out is logged, once. */
export async function takeReply(repo: Repo, limit: Limit): Promise<boolean> {
  const hits = await repo.hit(limit.key, limit.expiresAt);
  if (hits === limit.max + 1) await repo.log("wa_limited");
  return hits <= limit.max;
}

export async function repliesLeft(repo: Repo, limit: Limit): Promise<boolean> {
  return (await repo.countHits(limit.key)) < limit.max;
}

/**
 * The caller's network as the host reports it. Vercel overwrites x-forwarded-for with the caller's
 * address "to prevent IP spoofing" (its request headers docs), so a client cannot pick its own there.
 */
export function clientAddress(headers: Headers): string {
  return networkOf(headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "");
}

/** IPv4 as is. IPv6 cut to its /64: one subscriber usually holds a whole /64 and could rotate within it. */
export function networkOf(ip: string): string {
  const raw = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (!raw) return "unknown";
  const v4 = raw.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1];
  if (!raw.includes(":")) return raw.slice(0, 64);
  const [head, tail] = raw.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = raw.includes("::") ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}
