import { describe, expect, it } from "vitest";
import { MemoryRepo } from "@/core/memory-repo";
import { addBooking, blockRange, getAgenda, toggleClosure, updateSettings } from "@/core/service";
import { bookableTimes, slotTimes } from "@/core/slots";
import { addDays, istanbulDate, istanbulTime, toIso, weekdayOf } from "@/core/time";
import { DEFAULT_SETTINGS } from "@/core/types";
import { minutes, MON_10 } from "./helpers";

describe("Istanbul time", () => {
  it("uses Istanbul dates, not UTC dates", () => {
    const lateEvening = new Date("2026-11-30T21:30:00Z"); // 00:30 on 1 December in Istanbul
    expect(istanbulDate(lateEvening)).toBe("2026-12-01");
    expect(istanbulTime(lateEvening)).toBe("00:30");
    expect(toIso("2026-12-01", "00:30")).toBe("2026-11-30T21:30:00.000Z");
  });

  it("walks the calendar across months", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOf("2026-11-29")).toBe(0);
  });
});

describe("slots", () => {
  it("generates 30-minute slots from opening to 30 minutes before closing", () => {
    const times = slotTimes(DEFAULT_SETTINGS);
    expect(times).toHaveLength(22);
    expect(times[0]).toBe("09:00");
    expect(times.at(-1)).toBe("19:30");
  });

  it("never offers a slot that starts within 15 minutes", () => {
    const times = bookableTimes("2026-11-30", DEFAULT_SETTINGS, [], minutes(MON_10, 20), null);
    expect(times[0]).toBe("11:00"); // at 10:20, 10:30 is only 10 minutes away
    expect(bookableTimes("2026-11-30", DEFAULT_SETTINGS, [], minutes(MON_10, 10), null)[0]).toBe("10:30");
    expect(bookableTimes("2026-11-30", DEFAULT_SETTINGS, [], new Date("2026-11-30T06:30:00Z"), null)[0]).toBe("10:00");
  });
});

/** One day of the agenda, the way the barber's app reads it. */
const dayOf = async (repo: MemoryRepo, date: string) => {
  const day = (await getAgenda(repo, MON_10)).days.find((d) => d.date === date);
  if (!day) throw new Error(`${date} is outside the agenda`);
  return day;
};

describe("barber schedule", () => {
  it("marks past slots, the current slot and the weekly day off", async () => {
    const repo = new MemoryRepo();
    const today = await dayOf(repo, "2026-11-30");
    expect(today.slots.find((s) => s.time === "09:00")?.isPast).toBe(true);
    expect(today.slots.find((s) => s.time === "10:00")?.isNow).toBe(true);
    expect((await dayOf(repo, "2026-12-06")).closed).toBe("WEEKLY");
  });

  it("still shows a booking that falls outside new opening hours", async () => {
    const repo = new MemoryRepo();
    await addBooking(repo, { date: "2026-12-01", time: "19:30", name: "Kerem" }, MON_10, "tr");
    await updateSettings(repo, { ...DEFAULT_SETTINGS, closeTime: "18:00" }, "tr");
    const day = await dayOf(repo, "2026-12-01");
    expect(day.slots.at(-1)).toMatchObject({ time: "19:30", status: "BOOKED" });
  });

  it("names a free manual booking and refuses a taken or past slot", async () => {
    const repo = new MemoryRepo();
    const ok = await addBooking(repo, { date: "2026-11-30", time: "15:00", name: " " }, MON_10, "tr");
    expect(ok.ok && ok.appointment.customerName).toBe("Müşteri");
    expect(await addBooking(repo, { date: "2026-11-30", time: "15:00" }, MON_10, "tr")).toMatchObject({ ok: false, status: 409, code: "TAKEN" });
    expect(await addBooking(repo, { date: "2026-11-30", time: "09:00" }, MON_10, "tr")).toMatchObject({ ok: false, code: "PAST" });
    expect(await addBooking(repo, { date: "2026-11-30", time: "15:10" }, MON_10, "tr")).toMatchObject({ ok: false, code: "INVALID" });
  });

  it("closes a range for an errand, skipping past and taken slots", async () => {
    const repo = new MemoryRepo();
    await repo.createBlocks([toIso("2026-11-30", "15:00")]);
    const result = await blockRange(repo, { date: "2026-11-30", from: "14:00", to: "16:00" }, MON_10, "tr");
    expect(result).toMatchObject({ ok: true, blocked: 3 });
    const day = await dayOf(repo, "2026-11-30");
    expect(day.slots.filter((s) => s.status === "BLOCKED").map((s) => s.time)).toEqual(["14:00", "14:30", "15:00", "15:30"]);
  });

  it("refuses to close a range over a customer booking and names it", async () => {
    const repo = new MemoryRepo();
    await addBooking(repo, { date: "2026-11-30", time: "14:30", name: "Ahmet" }, MON_10, "tr");
    const result = await blockRange(repo, { date: "2026-11-30", from: "14:00", to: "16:00" }, MON_10, "tr");
    expect(result).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
    expect(!result.ok && result.message).toBe("Bu aralıkta randevu var: 14:30 Ahmet. Önce iptal etmelisin.");
    expect((await repo.listConfirmed(toIso("2026-11-30", "00:00"), toIso("2026-12-01", "00:00"))).length).toBe(1);
  });

  it("toggles a full-day closure without touching bookings", async () => {
    const repo = new MemoryRepo();
    await addBooking(repo, { date: "2026-12-02", time: "11:00", name: "Can" }, MON_10, "tr");
    expect(await toggleClosure(repo, "2026-12-02", "tr")).toMatchObject({ ok: true, closed: true });
    const day = await dayOf(repo, "2026-12-02");
    expect(day.closed).toBe("CLOSURE");
    expect(day.slots.map((s) => s.status)).toEqual(["BOOKED"]);
    expect(await toggleClosure(repo, "2026-12-02", "tr")).toMatchObject({ ok: true, closed: false });
  });

  it("validates settings", async () => {
    const repo = new MemoryRepo();
    expect((await updateSettings(repo, { openTime: "10:15", closeTime: "20:00", closedWeekdays: [0] }, "tr")).ok).toBe(false);
    expect((await updateSettings(repo, { openTime: "10:00", closeTime: "09:00", closedWeekdays: [0] }, "tr")).ok).toBe(false);
    expect((await updateSettings(repo, { openTime: "10:00", closeTime: "19:00", closedWeekdays: [0, 1, 2, 3, 4, 5, 6] }, "tr")).ok).toBe(false);
    expect(await updateSettings(repo, { openTime: "10:00", closeTime: "19:00", closedWeekdays: [1, 0, 1] }, "tr")).toMatchObject({
      ok: true,
      settings: { closedWeekdays: [0, 1] },
    });
    expect(addDays("2026-11-30", 0)).toBe("2026-11-30");
  });
});
