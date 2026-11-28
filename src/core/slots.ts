import { isSlotBoundary, istanbulDate, istanbulTime, minutesOf, SLOT_MINUTES, SLOT_MS, timeOfMinutes, toInstant, weekdayOf } from "./time";
import type { Appointment, ClosedReason, Settings } from "./types";

/** Open days with free times that the bot offers. */
export const BOOKING_DAYS = 7;
/** How far ahead the bot looks to find those days. */
export const BOOKING_SEARCH_DAYS = 28;
/** Days shown in the barber's date strip. */
export const STRIP_DAYS = 14;
/** Customers cannot book a slot that starts sooner than this. */
export const MIN_LEAD_MINUTES = 15;

export type SlotStatus = "FREE" | "BOOKED" | "BLOCKED";

export interface DaySlot {
  time: string;
  startTime: string;
  status: SlotStatus;
  /** The slot has fully passed. */
  isPast: boolean;
  /** The slot is running right now. */
  isNow: boolean;
  appointment: Appointment | null;
}

/** Slot start times for one day, e.g. 09:00 ... 19:30 for 09:00 to 20:00. */
export function slotTimes(settings: Settings): string[] {
  const times: string[] = [];
  const close = minutesOf(settings.closeTime);
  for (let m = minutesOf(settings.openTime); m + SLOT_MINUTES <= close; m += SLOT_MINUTES) {
    times.push(timeOfMinutes(m));
  }
  return times;
}

export function closedReason(date: string, settings: Settings, closures: ReadonlySet<string>): ClosedReason {
  if (closures.has(date)) return "CLOSURE";
  if (settings.closedWeekdays.includes(weekdayOf(date))) return "WEEKLY";
  return null;
}

export function groupByDate(appointments: Appointment[]): Map<string, Appointment[]> {
  const byDate = new Map<string, Appointment[]>();
  for (const a of appointments) {
    const date = istanbulDate(new Date(a.startTime));
    const list = byDate.get(date);
    if (list) list.push(a);
    else byDate.set(date, [a]);
  }
  return byDate;
}

/**
 * The barber's view of one day. A closed day shows only the rows that already exist,
 * and a booking outside today's hours (hours changed after it was made) still shows up.
 */
export function buildDay(
  date: string,
  settings: Settings,
  appointments: Appointment[],
  now: Date,
  closed: ClosedReason,
): DaySlot[] {
  const byTime = new Map<string, Appointment>();
  for (const a of appointments) {
    const at = new Date(a.startTime);
    if (istanbulDate(at) === date) byTime.set(istanbulTime(at), a);
  }
  const times = new Set(closed ? [] : slotTimes(settings));
  for (const t of byTime.keys()) times.add(t);

  const nowMs = now.getTime();
  return [...times].sort().map((time) => {
    const start = toInstant(date, time).getTime();
    const appointment = byTime.get(time) ?? null;
    return {
      time,
      startTime: new Date(start).toISOString(),
      status: appointment ? (appointment.type === "BLOCKED" ? "BLOCKED" : "BOOKED") : "FREE",
      isPast: start + SLOT_MS <= nowMs,
      isNow: start <= nowMs && nowMs < start + SLOT_MS,
      appointment,
    };
  });
}

/** Times a customer can book: free, inside opening hours and at least MIN_LEAD_MINUTES ahead. */
export function bookableTimes(
  date: string,
  settings: Settings,
  appointments: Appointment[],
  now: Date,
  closed: ClosedReason,
): string[] {
  if (closed) return [];
  const taken = new Set(
    appointments
      .filter((a) => istanbulDate(new Date(a.startTime)) === date)
      .map((a) => istanbulTime(new Date(a.startTime))),
  );
  const cutoff = now.getTime() + MIN_LEAD_MINUTES * 60_000;
  return slotTimes(settings).filter((t) => !taken.has(t) && toInstant(date, t).getTime() >= cutoff);
}

/** Slot start times in [from, to). */
export function timesInRange(from: string, to: string): string[] {
  const times: string[] = [];
  for (let m = minutesOf(from); m < minutesOf(to); m += SLOT_MINUTES) times.push(timeOfMinutes(m));
  return times;
}

export function validateSettings(input: unknown): Settings | null {
  const s = input as Partial<Settings> | null;
  if (!s || !isSlotBoundary(s.openTime) || !isSlotBoundary(s.closeTime)) return null;
  if (minutesOf(s.closeTime) - minutesOf(s.openTime) < SLOT_MINUTES) return null;
  if (!Array.isArray(s.closedWeekdays)) return null;
  if (s.closedWeekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return null;
  const closedWeekdays = [...new Set(s.closedWeekdays)].sort((a, b) => a - b);
  if (closedWeekdays.length === 7) return null;
  return { openTime: s.openTime, closeTime: s.closeTime, closedWeekdays };
}
