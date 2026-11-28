/**
 * Istanbul wall-clock helpers.
 *
 * Turkey has stayed on UTC+3 all year since 2016 (no daylight saving time), so a fixed
 * offset is exact and keeps every calculation deterministic on any server or browser.
 * Dates are "YYYY-MM-DD" and times are "HH:MM", both in Istanbul time.
 * Instants are Dates or ISO strings in UTC.
 */
export const TIME_ZONE = "Europe/Istanbul";
export const SLOT_MINUTES = 30;
export const SLOT_MS = SLOT_MINUTES * 60_000;

const OFFSET_MS = 3 * 60 * 60_000;
const OFFSET = "+03:00";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function shifted(at: Date): string {
  return new Date(at.getTime() + OFFSET_MS).toISOString();
}

/** Calendar date in Istanbul for an instant. */
export function istanbulDate(at: Date): string {
  return shifted(at).slice(0, 10);
}

/** Wall-clock time in Istanbul for an instant. */
export function istanbulTime(at: Date): string {
  return shifted(at).slice(11, 16);
}

export function toInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00${OFFSET}`);
}

export function toIso(date: string, time: string): string {
  return toInstant(date, time).toISOString();
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function timeOfMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isValidTime(value: unknown): value is string {
  return typeof value === "string" && TIME_RE.test(value);
}

/** A valid "HH:MM" on a :00 or :30 boundary. */
export function isSlotBoundary(value: unknown): value is string {
  return isValidTime(value) && minutesOf(value) % SLOT_MINUTES === 0;
}

/** [start of date, start of next day) as ISO instants. */
export function dayRange(date: string): [string, string] {
  return [toIso(date, "00:00"), toIso(addDays(date, 1), "00:00")];
}
