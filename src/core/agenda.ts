import type { DaySlot } from "./slots";
import { minutesOf, SLOT_MINUTES, timeOfMinutes } from "./time";

/**
 * Turns a day's 30-minute slots into what the barber reads, calendar-agenda style:
 * one card per booking, back-to-back closed slots merged into one range, upcoming free time
 * merged into one quiet gap, and a "now" line between what is over and what is next.
 * Past free time is dropped: nothing can be done with it.
 */
export type AgendaItem =
  | { kind: "booking"; key: string; slot: DaySlot; from: string; to: string }
  | { kind: "closed"; key: string; from: string; to: string; ids: string[]; isPast: boolean }
  | { kind: "free"; key: string; from: string; to: string; times: string[] }
  | { kind: "now"; key: string };

const endOf = (time: string) => timeOfMinutes(minutesOf(time) + SLOT_MINUTES);

export function agendaItems(slots: DaySlot[], isToday: boolean): AgendaItem[] {
  const items: AgendaItem[] = [];
  let nowPlaced = !isToday;

  for (const slot of slots) {
    if (!nowPlaced && !slot.isPast) {
      items.push({ kind: "now", key: "now" });
      nowPlaced = true;
    }
    const last = items.at(-1);

    if (slot.status === "FREE") {
      if (slot.isPast) continue;
      if (last?.kind === "free" && last.to === slot.time) {
        last.to = endOf(slot.time);
        last.times.push(slot.time);
      } else {
        items.push({ kind: "free", key: `free-${slot.time}`, from: slot.time, to: endOf(slot.time), times: [slot.time] });
      }
    } else if (slot.status === "BLOCKED" && slot.appointment) {
      if (last?.kind === "closed" && last.to === slot.time && last.isPast === slot.isPast) {
        last.to = endOf(slot.time);
        last.ids.push(slot.appointment.id);
      } else {
        items.push({
          kind: "closed",
          key: `closed-${slot.time}`,
          from: slot.time,
          to: endOf(slot.time),
          ids: [slot.appointment.id],
          isPast: slot.isPast,
        });
      }
    } else if (slot.appointment) {
      items.push({ kind: "booking", key: slot.appointment.id, slot, from: slot.time, to: endOf(slot.time) });
    }
  }

  if (!nowPlaced) items.push({ kind: "now", key: "now" });
  return items;
}
