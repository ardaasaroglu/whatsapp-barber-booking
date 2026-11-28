import { COPY, type AppCopy } from "./copy";
import type { Repo } from "./repo";
import { buildDay, closedReason, groupByDate, STRIP_DAYS, timesInRange, validateSettings, type DaySlot } from "./slots";
import { addDays, isSlotBoundary, isValidDate, istanbulDate, istanbulTime, minutesOf, SLOT_MS, toInstant, toIso } from "./time";
import type { Appointment, ClosedReason, Locale, Settings } from "./types";

/**
 * Barber-side use cases. The API routes and the browser demo both call these,
 * so the live app and the demo can never drift apart.
 */

export type ErrorCode = keyof AppCopy["errors"] | "CONFLICT";

export type Failure = { ok: false; status: number; code: ErrorCode; message: string };
export type Success<T extends object = object> = { ok: true; message?: string } & T;
export type ServiceResult<T extends object = object> = Success<T> | Failure;

export interface StripDay {
  date: string;
  bookings: number;
  closed: ClosedReason;
}

export interface ScheduleView {
  date: string;
  today: string;
  now: string;
  settings: Settings;
  closed: ClosedReason;
  slots: DaySlot[];
  strip: StripDay[];
}

function fail(status: number, code: ErrorCode, locale: Locale, message?: string): Failure {
  const copy = COPY[locale].app;
  return { ok: false, status, code, message: message ?? (code === "CONFLICT" ? copy.errors.TAKEN : copy.errors[code]) };
}

export async function getSchedule(repo: Repo, requestedDate: string | null, now: Date): Promise<ScheduleView> {
  const today = istanbulDate(now);
  const date = requestedDate && isValidDate(requestedDate) ? requestedDate : today;
  const stripEnd = addDays(today, STRIP_DAYS - 1);
  const first = date < today ? date : today;
  const last = date > stripEnd ? date : stripEnd;

  const [settings, closureList, appointments] = await Promise.all([
    repo.getSettings(),
    repo.listClosures(first, last),
    repo.listConfirmed(toIso(first, "00:00"), toIso(addDays(last, 1), "00:00")),
  ]);
  const closures = new Set(closureList);
  const byDate = groupByDate(appointments);
  const closed = closedReason(date, settings, closures);

  return {
    date,
    today,
    now: now.toISOString(),
    settings,
    closed,
    slots: buildDay(date, settings, byDate.get(date) ?? [], now, closed),
    strip: Array.from({ length: STRIP_DAYS }, (_, i) => {
      const d = addDays(today, i);
      return {
        date: d,
        bookings: (byDate.get(d) ?? []).filter((a) => a.type === "BOOKING").length,
        closed: closedReason(d, settings, closures),
      };
    }),
  };
}

export interface AgendaDay {
  date: string;
  closed: ClosedReason;
  slots: DaySlot[];
}

export interface AgendaView {
  today: string;
  now: string;
  settings: Settings;
  days: AgendaDay[];
}

/** The next STRIP_DAYS days in one read: what the barber's agenda screen shows. */
export async function getAgenda(repo: Repo, now: Date, dayCount = STRIP_DAYS): Promise<AgendaView> {
  const today = istanbulDate(now);
  const last = addDays(today, dayCount - 1);
  const [settings, closureList, appointments] = await Promise.all([
    repo.getSettings(),
    repo.listClosures(today, last),
    repo.listConfirmed(toIso(today, "00:00"), toIso(addDays(last, 1), "00:00")),
  ]);
  const closures = new Set(closureList);
  const byDate = groupByDate(appointments);
  return {
    today,
    now: now.toISOString(),
    settings,
    days: Array.from({ length: dayCount }, (_, i) => {
      const date = addDays(today, i);
      const closed = closedReason(date, settings, closures);
      return { date, closed, slots: buildDay(date, settings, byDate.get(date) ?? [], now, closed) };
    }),
  };
}

function slotHasPassed(date: string, time: string, now: Date) {
  return toInstant(date, time).getTime() + SLOT_MS <= now.getTime();
}

export async function addBooking(
  repo: Repo,
  input: { date: unknown; time: unknown; name?: unknown },
  now: Date,
  locale: Locale,
): Promise<ServiceResult<{ appointment: Appointment }>> {
  const { date, time } = input;
  if (!isValidDate(date) || !isSlotBoundary(time)) return fail(400, "INVALID", locale);
  if (slotHasPassed(date, time, now)) return fail(400, "PAST", locale);
  const typed = typeof input.name === "string" ? input.name.trim().slice(0, 100) : "";
  const result = await repo.createAppointment({
    startTime: toIso(date, time),
    customerName: typed || COPY[locale].app.defaultName,
    customerPhone: null,
    waSenderId: null,
    type: "BOOKING",
    source: "BARBER",
  });
  if (!result.ok) return fail(409, "TAKEN", locale);
  return { ok: true, message: COPY[locale].app.added, appointment: result.appointment };
}

export async function blockSlot(
  repo: Repo,
  input: { date: unknown; time: unknown },
  now: Date,
  locale: Locale,
): Promise<ServiceResult<{ appointment: Appointment }>> {
  const { date, time } = input;
  if (!isValidDate(date) || !isSlotBoundary(time)) return fail(400, "INVALID", locale);
  if (slotHasPassed(date, time, now)) return fail(400, "PAST", locale);
  const result = await repo.createAppointment({
    startTime: toIso(date, time),
    customerName: "",
    customerPhone: null,
    waSenderId: null,
    type: "BLOCKED",
    source: "BARBER",
  });
  if (!result.ok) return fail(409, "TAKEN", locale);
  return { ok: true, message: COPY[locale].app.blockedOne, appointment: result.appointment };
}

/**
 * Closes every free slot in [from, to). Refuses (409) when a customer booking sits in the range,
 * because the bot cannot tell that customer: the barber has to cancel and notify them first.
 */
export async function blockRange(
  repo: Repo,
  input: { date: unknown; from: unknown; to: unknown },
  now: Date,
  locale: Locale,
): Promise<ServiceResult<{ blocked: number }>> {
  const { date, from, to } = input;
  if (!isValidDate(date) || !isSlotBoundary(from) || !isSlotBoundary(to)) return fail(400, "INVALID", locale);
  if (minutesOf(to) <= minutesOf(from)) return fail(400, "RANGE", locale);

  const existing = await repo.listConfirmed(toIso(date, from), toIso(date, to));
  const bookings = existing.filter((a) => a.type === "BOOKING");
  if (bookings.length) {
    const list = bookings.map((b) => `${istanbulTime(new Date(b.startTime))} ${b.customerName}`).join(", ");
    return fail(409, "CONFLICT", locale, COPY[locale].app.rangeConflict(list));
  }

  const starts = timesInRange(from, to)
    .filter((t) => !slotHasPassed(date, t, now))
    .map((t) => toIso(date, t));
  const blocked = await repo.createBlocks(starts);
  return { ok: true, message: COPY[locale].app.rangeBlocked(from, to), blocked };
}

export async function cancelAppointment(
  repo: Repo,
  id: unknown,
  locale: Locale,
): Promise<ServiceResult<{ appointment: Appointment }>> {
  if (typeof id !== "string" || !id) return fail(400, "INVALID", locale);
  const appointment = await repo.cancelAppointment(id);
  if (!appointment) return fail(404, "NOT_FOUND", locale);
  const copy = COPY[locale].app;
  return { ok: true, message: appointment.type === "BLOCKED" ? copy.unblocked : copy.cancelled, appointment };
}

/** Full-day closure toggle. Keeps existing bookings; stops new WhatsApp bookings for that day. */
export async function toggleClosure(repo: Repo, date: unknown, locale: Locale): Promise<ServiceResult<{ closed: boolean }>> {
  if (!isValidDate(date)) return fail(400, "INVALID", locale);
  const closed = (await repo.listClosures(date, date)).length === 0;
  await repo.setClosure(date, closed);
  const copy = COPY[locale].app;
  return { ok: true, closed, message: closed ? copy.shopClosed : copy.shopOpened };
}

export async function updateSettings(repo: Repo, input: unknown, locale: Locale): Promise<ServiceResult<{ settings: Settings }>> {
  const settings = validateSettings(input);
  if (!settings) return fail(400, "INVALID_SETTINGS", locale);
  await repo.saveSettings(settings);
  return { ok: true, message: COPY[locale].app.settingsSaved, settings };
}
