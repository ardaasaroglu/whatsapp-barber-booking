import { describe, expect, it } from "vitest";
import { buildDailyReport } from "@/core/report";
import type { Activity } from "@/core/repo";

const NOW = new Date("2026-11-29T06:00:00Z"); // Sunday 09:00 in Istanbul

const quiet: Activity = {
  bookingsWhatsApp: 4,
  bookingsManual: 2,
  cancellations: 1,
  messagesIn: 23,
  counts: { error: 0, signin: 0, signin_failed: 0, wa_sent: 18, wa_failed: 0, wa_limited: 0 },
  sentThisMonth: 312,
  latestProblems: [],
};

describe("daily report", () => {
  it("says all good with the day's numbers", () => {
    const { text, problems } = buildDailyReport({ shopName: "Berber", now: NOW, database: { ok: true, ms: 120 }, whatsapp: { state: "ok" }, activity: quiet });
    expect(problems).toBe(0);
    expect(text.split("\n")[0]).toBe("✅ Berber · Sun 29 Nov · all good");
    expect(text).toContain("• Bookings: 6 new (4 WhatsApp, 2 by hand), 1 cancelled");
    expect(text).toContain("• Bot: 23 messages in, 18 replies sent, 0 failed");
    expect(text).toContain("• WhatsApp messages: 312 of 1,000 free (31%)");
    expect(text).toContain("• Errors: none");
  });

  it("flags errors, failed sends and a nearly used free tier", () => {
    const busy: Activity = {
      ...quiet,
      counts: { ...quiet.counts, error: 1, wa_failed: 1, signin: 1 },
      sentThisMonth: 850,
      latestProblems: [
        { at: "2026-11-28T11:03:00Z", kind: "wa_failed", detail: "Meta answered 401: token expired" },
        { at: "2026-11-28T10:00:00Z", kind: "error", detail: "GET /api/agenda: timeout" },
      ],
    };
    const { text, problems } = buildDailyReport({ shopName: "Berber", now: NOW, database: { ok: true, ms: 90 }, whatsapp: { state: "ok" }, activity: busy });
    expect(problems).toBe(2);
    expect(text.split("\n")[0]).toBe("⚠️ Berber · Sun 29 Nov · 2 problems");
    expect(text).toContain("   14:03 send failed: Meta answered 401: token expired");
    expect(text).toContain("• Sign-ins: 1 new device");
    expect(text).toContain("Close to the free limit");
  });

  it("names customers who used up their monthly replies, without counting it as a problem", () => {
    const capped: Activity = { ...quiet, counts: { ...quiet.counts, wa_limited: 1 } };
    const { text, problems } = buildDailyReport({ shopName: "Berber", now: NOW, database: { ok: true, ms: 90 }, whatsapp: { state: "ok" }, activity: capped });
    expect(problems).toBe(0);
    expect(text).toContain("• Bot: 23 messages in, 18 replies sent, 0 failed, 1 customer hit the monthly reply cap");
  });

  it("still reports when the database is down", () => {
    const { text, problems } = buildDailyReport({
      shopName: "Berber",
      now: NOW,
      database: { ok: false, error: "fetch failed" },
      whatsapp: { state: "off" },
      activity: null,
    });
    expect(problems).toBe(1);
    expect(text).toContain("• Database: FAILED, fetch failed");
    expect(text).toContain("• WhatsApp: not connected yet");
    expect(text).toContain("Activity: unavailable");
  });
});
