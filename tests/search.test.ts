import { describe, expect, it } from "vitest";
import { foldText, searchBookings } from "@/core/search";
import type { AgendaDay } from "@/core/service";
import type { DaySlot } from "@/core/slots";

function slot(time: string, name: string | null, options: { phone?: string; blocked?: boolean } = {}): DaySlot {
  return {
    time,
    startTime: `2026-12-01T${time}:00.000Z`,
    status: name === null ? "FREE" : options.blocked ? "BLOCKED" : "BOOKED",
    isPast: false,
    isNow: false,
    appointment:
      name === null
        ? null
        : {
            id: `${time}-${name}`,
            startTime: `2026-12-01T${time}:00.000Z`,
            customerName: name,
            customerPhone: options.phone ?? null,
            waSenderId: null,
            type: options.blocked ? "BLOCKED" : "BOOKING",
            source: "BARBER",
            status: "CONFIRMED",
            createdAt: "2026-11-28T10:00:00.000Z",
          },
  };
}

const days: AgendaDay[] = [
  { date: "2026-12-01", closed: null, slots: [slot("09:00", "Mert Şahin"), slot("09:30", null), slot("10:00", "Kapalı", { blocked: true })] },
  { date: "2026-12-02", closed: null, slots: [slot("11:00", "Berk", { phone: "905551234567" }), slot("11:30", "IŞIK Can")] },
];

describe("customer search", () => {
  it("folds Turkish letters and case", () => {
    expect(foldText("Şahin IŞIK Çağrı Ümit")).toBe("sahin isik cagri umit");
  });

  it("finds a name typed without Turkish letters", () => {
    expect(searchBookings(days, "sahin").map((h) => h.slot.appointment?.customerName)).toEqual(["Mert Şahin"]);
    expect(searchBookings(days, "isik").map((h) => h.slot.appointment?.customerName)).toEqual(["IŞIK Can"]);
  });

  it("finds a phone from three digits on", () => {
    expect(searchBookings(days, "1234").map((h) => h.slot.appointment?.customerName)).toEqual(["Berk"]);
    expect(searchBookings(days, "55")).toEqual([]);
  });

  it("skips closed time and lists the soonest first", () => {
    expect(searchBookings(days, "kapalı")).toEqual([]);
    expect(searchBookings(days, "a").map((h) => h.date)).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("returns nothing for an empty query", () => {
    expect(searchBookings(days, "   ")).toEqual([]);
  });
});
