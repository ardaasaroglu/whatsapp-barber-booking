import { describe, expect, it } from "vitest";
import { MemoryRepo } from "@/core/memory-repo";
import {
  clearSignInTries,
  clientAddress,
  networkOf,
  replyLimit,
  repliesLeft,
  REPLIES_PER_MONTH,
  reserveSignInTry,
  SIGNIN_TRIES_PER_DAY,
  SIGNIN_TRIES_PER_HOUR,
  takeReply,
} from "@/server/rate-limits";
import { minutes, MON_10, repoFactories } from "./helpers";

describe("client addresses", () => {
  it("keeps IPv4 and cuts IPv6 to its /64, so rotating within one subscriber's block does not help", () => {
    expect(networkOf("203.0.113.7")).toBe("203.0.113.7");
    expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(networkOf("2001:0db8:85a3:0000:0000:8a2e:0370:7334")).toBe("2001:db8:85a3:0::/64");
    expect(networkOf("2001:db8:85a3::1")).toBe("2001:db8:85a3:0::/64");
    expect(networkOf("2001:db8:85a3::ffff")).toBe(networkOf("2001:db8:85a3:0:1234::1"));
    expect(networkOf("")).toBe("unknown");
  });

  it("reads the address the host put in x-forwarded-for", () => {
    expect(clientAddress(new Headers({ "x-forwarded-for": "198.51.100.4, 10.0.0.1" }))).toBe("198.51.100.4");
    expect(clientAddress(new Headers({ "x-real-ip": "198.51.100.5" }))).toBe("198.51.100.5");
    expect(clientAddress(new Headers())).toBe("unknown");
  });
});

describe.each(repoFactories)("sign-in tries (%s)", (_name, makeRepo) => {
  it("lets exactly 5 of 20 simultaneous tries through", async () => {
    const repo = await makeRepo();
    const verdicts = await Promise.all(Array.from({ length: 20 }, () => reserveSignInTry(repo, "203.0.113.7", MON_10)));
    expect(verdicts.filter(Boolean)).toHaveLength(SIGNIN_TRIES_PER_HOUR);
  });

  it("locks one client without locking anyone else, and opens again the next hour", async () => {
    const repo = await makeRepo();
    for (let i = 0; i < SIGNIN_TRIES_PER_HOUR; i++) await reserveSignInTry(repo, "203.0.113.7", MON_10);
    expect(await reserveSignInTry(repo, "203.0.113.7", MON_10)).toBe(false);
    expect(await reserveSignInTry(repo, "198.51.100.4", MON_10)).toBe(true);
    expect(await reserveSignInTry(repo, "203.0.113.7", minutes(MON_10, 60))).toBe(true);
  });

  it("gives a client its tries back after a correct PIN", async () => {
    const repo = await makeRepo();
    for (let i = 0; i < SIGNIN_TRIES_PER_HOUR; i++) await reserveSignInTry(repo, "203.0.113.7", MON_10);
    await clearSignInTries(repo, "203.0.113.7", MON_10);
    expect(await reserveSignInTry(repo, "203.0.113.7", MON_10)).toBe(true);
  });

  it("caps everyone together at 200 a day, and a locked client cannot use that up", async () => {
    const repo = await makeRepo();
    // One client hammering: only its own 5 count toward the shared cap.
    for (let i = 0; i < 50; i++) await reserveSignInTry(repo, "192.0.2.1", MON_10);
    // Many clients, 5 each: 5 + 39 × 5 = 200.
    for (let c = 0; c < 39; c++) {
      for (let i = 0; i < SIGNIN_TRIES_PER_HOUR; i++) expect(await reserveSignInTry(repo, `198.51.100.${c}`, MON_10)).toBe(true);
    }
    expect(SIGNIN_TRIES_PER_DAY).toBe(200);
    expect(await reserveSignInTry(repo, "203.0.113.99", MON_10)).toBe(false);
    expect(await reserveSignInTry(repo, "203.0.113.99", new Date("2026-12-01T07:00:00Z"))).toBe(true); // a new Istanbul day
  }, 60_000);
});

describe("bot replies per customer", () => {
  it("allows 30 a month, logs the first refusal once, and starts again next month", async () => {
    const repo = new MemoryRepo();
    const budget = replyLimit("US.1", MON_10);
    for (let i = 0; i < REPLIES_PER_MONTH; i++) expect(await takeReply(repo, budget)).toBe(true);
    expect(await repliesLeft(repo, budget)).toBe(false);
    expect(await takeReply(repo, budget)).toBe(false);
    expect(await takeReply(repo, budget)).toBe(false);
    expect((await repo.activity(new Date(0).toISOString(), new Date(0).toISOString())).counts.wa_limited).toBe(1);

    expect(await repliesLeft(repo, replyLimit("US.2", MON_10))).toBe(true); // another customer
    expect(await repliesLeft(repo, replyLimit("US.1", new Date("2026-12-01T07:00:00Z")))).toBe(true); // December
  });

  it("keeps a separate budget for deletion requests, and no phone number in any key", () => {
    const reply = replyLimit("905551112233", MON_10);
    const erase = replyLimit("905551112233", MON_10, true);
    expect(erase.key).not.toBe(reply.key);
    expect(erase.max).toBe(5);
    expect(`${reply.key}${erase.key}`).not.toContain("905551112233");
    expect(reply.expiresAt).toBe("2026-11-30T21:00:00.000Z"); // 1 December, 00:00 in Istanbul
  });
});
