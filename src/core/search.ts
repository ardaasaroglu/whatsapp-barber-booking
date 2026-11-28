import type { AgendaDay } from "./service";
import type { DaySlot } from "./slots";

export interface SearchHit {
  date: string;
  slot: DaySlot;
}

const FOLD: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };

/** Lowercases the Turkish way and drops accents, so "sahin" finds "Şahin" and "isik" finds "IŞIK". */
export function foldText(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşü]/g, (c) => FOLD[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/**
 * Bookings whose customer name, or phone (from three digits on), matches the query, soonest first.
 * It searches what the agenda already holds, so a customer who calls is found in one step.
 */
export function searchBookings(days: AgendaDay[], query: string): SearchHit[] {
  const text = foldText(query.trim());
  if (!text) return [];
  const digits = query.replace(/\D/g, "");
  const hits: SearchHit[] = [];
  for (const day of days) {
    for (const slot of day.slots) {
      const appointment = slot.appointment;
      if (slot.status !== "BOOKED" || !appointment) continue;
      const byName = foldText(appointment.customerName).includes(text);
      const byPhone = digits.length >= 3 && (appointment.customerPhone ?? "").includes(digits);
      if (byName || byPhone) hits.push({ date: day.date, slot });
    }
  }
  return hits;
}
