import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";

// The real route against a throwaway local Postgres (PGlite), with Telegram and WhatsApp unset.
beforeAll(() => {
  process.env.CRON_SECRET = "test-cron-secret-1234";
  process.env.PGLITE_DIR = mkdtempSync(join(tmpdir(), "barber-health-"));
  delete process.env.DATABASE_URL;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
});

const call = async (authorization?: string) => {
  const { GET } = await import("@/app/api/health/route");
  return GET(new NextRequest("http://localhost/api/health", { headers: authorization ? { authorization } : {} }));
};

describe("daily report route", () => {
  it("refuses calls without the cron secret", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
  });

  it("checks the database, counts the day and reports", async () => {
    const response = await call("Bearer test-cron-secret-1234");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, problems: 0, delivered: false, pruned: 0 });
  }, 30_000);
});
