import { describe, expect, it } from "vitest";
import type { NewAppointment } from "@/core/types";
import { toIso } from "@/core/time";
import { repoFactories } from "./helpers";

const NOW = toIso("2026-11-30", "10:00");
const at = (time: string, date = "2026-11-30") => toIso(date, time);
const booking = (startTime: string, extra: Partial<NewAppointment> = {}): NewAppointment => ({
  startTime,
  customerName: "Ahmet",
  customerPhone: null,
  waSenderId: null,
  type: "BOOKING",
  source: "BARBER",
  ...extra,
});

describe.each(repoFactories)("%s repo contract", (_name, makeRepo) => {
  it("allows one confirmed row per slot", async () => {
    const repo = await makeRepo();
    expect((await repo.createAppointment(booking(at("14:00")))).ok).toBe(true);
    expect(await repo.createAppointment(booking(at("14:00"), { customerName: "Mehmet" }))).toEqual({ ok: false, reason: "TAKEN" });
  });

  it("frees a slot after cancelling it", async () => {
    const repo = await makeRepo();
    const first = await repo.createAppointment(booking(at("14:00")));
    if (!first.ok) throw new Error("setup failed");
    expect((await repo.cancelAppointment(first.appointment.id))?.status).toBe("CANCELLED");
    expect(await repo.cancelAppointment(first.appointment.id)).toBeNull();
    expect((await repo.createAppointment(booking(at("14:00")))).ok).toBe(true);
  });

  it("returns null for unknown ids instead of throwing", async () => {
    const repo = await makeRepo();
    expect(await repo.getAppointment("not-a-uuid")).toBeNull();
    expect(await repo.cancelAppointment("not-a-uuid")).toBeNull();
  });

  it("lists confirmed rows in a time range, earliest first", async () => {
    const repo = await makeRepo();
    await repo.createAppointment(booking(at("15:00")));
    await repo.createAppointment(booking(at("09:00")));
    await repo.createAppointment(booking(at("09:00", "2026-12-01")));
    const rows = await repo.listConfirmed(at("00:00"), at("00:00", "2026-12-01"));
    expect(rows.map((r) => r.startTime)).toEqual([at("09:00"), at("15:00")]);
  });

  it("books for a WhatsApp customer and replaces their future booking in one step", async () => {
    const repo = await makeRepo();
    const sender = { waSenderId: "US.1", source: "WHATSAPP" as const };
    const first = await repo.bookForSender({ ...booking(at("11:00")), ...sender }, NOW);
    expect(first.ok && first.replaced).toEqual([]);

    const second = await repo.bookForSender({ ...booking(at("12:00", "2026-12-01")), ...sender }, NOW);
    if (!second.ok) throw new Error("expected success");
    expect(second.replaced.map((r) => r.startTime)).toEqual([at("11:00")]);
    expect((await repo.findActiveBooking("US.1", NOW))?.startTime).toBe(at("12:00", "2026-12-01"));
  });

  it("keeps the old booking when the new slot is already taken", async () => {
    const repo = await makeRepo();
    const sender = { waSenderId: "US.1", source: "WHATSAPP" as const };
    await repo.bookForSender({ ...booking(at("11:00")), ...sender }, NOW);
    await repo.createAppointment(booking(at("16:00")));

    expect(await repo.bookForSender({ ...booking(at("16:00")), ...sender }, NOW)).toEqual({ ok: false, reason: "TAKEN" });
    expect((await repo.findActiveBooking("US.1", NOW))?.startTime).toBe(at("11:00"));
  });

  it("blocks free slots and skips taken ones", async () => {
    const repo = await makeRepo();
    await repo.createAppointment(booking(at("13:30")));
    expect(await repo.createBlocks([at("13:00"), at("13:30"), at("14:00")])).toBe(2);
    const rows = await repo.listConfirmed(at("13:00"), at("14:30"));
    expect(rows.map((r) => r.type)).toEqual(["BLOCKED", "BOOKING", "BLOCKED"]);
  });

  it("remembers each WhatsApp message id once", async () => {
    const repo = await makeRepo();
    expect(await repo.markMessageProcessed("wamid.A")).toBe(true);
    expect(await repo.markMessageProcessed("wamid.A")).toBe(false);
  });

  it("stores contacts and finds them by phone", async () => {
    const repo = await makeRepo();
    const contact = { senderId: "US.9", phone: "905550000000", name: "Can", lastInboundAt: NOW, pausedUntil: null };
    await repo.saveContact(contact);
    expect(await repo.getContact("US.9")).toEqual(contact);
    expect((await repo.findContactByPhone("905550000000"))?.senderId).toBe("US.9");
    await repo.saveContact({ ...contact, pausedUntil: at("10:30") });
    expect((await repo.getContact("US.9"))?.pausedUntil).toBe(at("10:30"));
  });

  it("saves settings and closures", async () => {
    const repo = await makeRepo();
    await repo.saveSettings({ openTime: "10:00", closeTime: "21:30", closedWeekdays: [0, 1] });
    expect(await repo.getSettings()).toEqual({ openTime: "10:00", closeTime: "21:30", closedWeekdays: [0, 1] });
    await repo.setClosure("2026-12-03", true);
    await repo.setClosure("2026-12-03", true);
    expect(await repo.listClosures("2026-12-01", "2026-12-31")).toEqual(["2026-12-03"]);
    await repo.setClosure("2026-12-03", false);
    expect(await repo.listClosures("2026-12-01", "2026-12-31")).toEqual([]);
  });

  it("counts recent login failures and clears them", async () => {
    const repo = await makeRepo();
    const since = new Date(Date.now() - 60_000).toISOString();
    await repo.recordLoginFailure();
    await repo.recordLoginFailure();
    expect(await repo.countLoginFailures(since)).toBe(2);
    await repo.clearLoginFailures();
    expect(await repo.countLoginFailures(since)).toBe(0);
  });

  it("counts a day of activity for the daily report", async () => {
    const repo = await makeRepo();
    const since = new Date(Date.now() - 60_000).toISOString();
    const monthStart = new Date(Date.now() - 86_400_000).toISOString();
    const wa = await repo.createAppointment(booking(at("11:00"), { source: "WHATSAPP", waSenderId: "US.1", customerPhone: "905551112233" }));
    await repo.createAppointment(booking(at("11:30")));
    await repo.createBlocks([at("15:00")]);
    if (!wa.ok) throw new Error("setup failed");
    await repo.cancelAppointment(wa.appointment.id);
    await repo.markMessageProcessed("wamid.1");
    await repo.log("wa_sent");
    await repo.log("wa_sent");
    await repo.log("wa_failed", "Meta answered 401");
    await repo.log("error", "GET /api/agenda: boom");
    await repo.log("signin");

    const activity = await repo.activity(since, monthStart);
    expect(activity).toMatchObject({ bookingsWhatsApp: 1, bookingsManual: 1, cancellations: 1, messagesIn: 1, sentThisMonth: 2 });
    expect(activity.counts).toEqual({ error: 1, signin: 1, signin_failed: 0, wa_sent: 2, wa_failed: 1 });
    expect(activity.latestProblems.map((p) => p.detail)).toEqual(["GET /api/agenda: boom", "Meta answered 401"]);
  });

  it("prunes old technical rows and keeps bookings", async () => {
    const repo = await makeRepo();
    const kept = await repo.createAppointment(booking(at("11:00")));
    await repo.createBlocks([at("15:00")]);
    await repo.markMessageProcessed("wamid.old");
    await repo.log("wa_sent");
    await repo.recordLoginFailure();

    expect(await repo.prune(new Date().toISOString())).toBe(0);
    // 60 days on: the log line, the message id, the failure and the past closed slot are gone.
    const later = new Date(Math.max(Date.now(), Date.parse(at("15:00"))) + 60 * 86_400_000).toISOString();
    expect(await repo.prune(later)).toBe(4);
    if (!kept.ok) throw new Error("setup failed");
    expect((await repo.getAppointment(kept.appointment.id))?.status).toBe("CONFIRMED");
    expect(await repo.markMessageProcessed("wamid.old")).toBe(true);
  });
});
