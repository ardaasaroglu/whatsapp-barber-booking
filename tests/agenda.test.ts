import { describe, expect, it } from "vitest";
import { agendaItems } from "@/core/agenda";
import { MemoryRepo } from "@/core/memory-repo";
import { addBooking, blockRange, getAgenda } from "@/core/service";
import { minutes, MON_10 } from "./helpers";

describe("barber agenda", () => {
  it("reads 14 days in one call, with closed days marked", async () => {
    const view = await getAgenda(new MemoryRepo(), MON_10);
    expect(view.days).toHaveLength(14);
    expect(view.days[0].date).toBe("2026-11-30");
    expect(view.days.find((d) => d.date === "2026-12-06")?.closed).toBe("WEEKLY");
  });

  it("shows bookings as cards, merges closed time and free time, and draws the now line", async () => {
    const repo = new MemoryRepo();
    await addBooking(repo, { date: "2026-11-30", time: "09:00", name: "Early" }, minutes(MON_10, -120), "tr");
    await addBooking(repo, { date: "2026-11-30", time: "11:00", name: "Ahmet" }, MON_10, "tr");
    await blockRange(repo, { date: "2026-11-30", from: "13:00", to: "14:30" }, MON_10, "tr");

    const today = (await getAgenda(repo, MON_10)).days[0];
    const items = agendaItems(today.slots, true);
    expect(items.map((i) => (i.kind === "booking" ? `booking ${i.from}` : i.kind === "now" ? "now" : `${i.kind} ${i.from}-${i.to}`))).toEqual([
      "booking 09:00",
      "now",
      "free 10:00-11:00",
      "booking 11:00",
      "free 11:30-13:00",
      "closed 13:00-14:30",
      "free 14:30-20:00",
    ]);
  });

  it("keeps the now line at the end once the whole day is over", async () => {
    const view = await getAgenda(new MemoryRepo(), new Date("2026-11-30T18:00:00Z")); // 21:00 Istanbul
    expect(agendaItems(view.days[0].slots, true)).toEqual([{ kind: "now", key: "now" }]);
  });

  it("draws no now line on other days", async () => {
    const view = await getAgenda(new MemoryRepo(), MON_10);
    const items = agendaItems(view.days[1].slots, false);
    expect(items).toEqual([{ kind: "free", key: "free-09:00", from: "09:00", to: "20:00", times: expect.any(Array) }]);
  });
});
