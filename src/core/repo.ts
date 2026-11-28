import type { Appointment, Contact, NewAppointment, Settings } from "./types";

export type CreateResult = { ok: true; appointment: Appointment } | { ok: false; reason: "TAKEN" };

export type BookResult =
  | { ok: true; appointment: Appointment; replaced: Appointment[] }
  | { ok: false; reason: "TAKEN" };

/**
 * Storage contract. PgRepo (Postgres, production) and MemoryRepo (browser demo, tests)
 * both implement it, and the same contract tests run against both.
 */
export interface Repo {
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  /** Closed dates between fromDate and toDate, inclusive. */
  listClosures(fromDate: string, toDate: string): Promise<string[]>;
  setClosure(date: string, closed: boolean): Promise<void>;

  /** Confirmed rows with fromIso <= start < toIso, earliest first. */
  listConfirmed(fromIso: string, toIso: string): Promise<Appointment[]>;
  getAppointment(id: string): Promise<Appointment | null>;
  /** Fails with TAKEN when the slot already holds a confirmed row (database unique index). */
  createAppointment(input: NewAppointment): Promise<CreateResult>;
  /** Inserts BLOCKED rows and skips slots that are already taken. Returns how many it inserted. */
  createBlocks(startTimes: string[]): Promise<number>;
  /** Cancels a confirmed row and returns it, or null when there was nothing to cancel. */
  cancelAppointment(id: string): Promise<Appointment | null>;

  /** The customer's next confirmed WhatsApp booking. */
  findActiveBooking(senderId: string, nowIso: string): Promise<Appointment | null>;
  /** Books a slot for a WhatsApp customer and cancels their other future bookings in one atomic step. */
  bookForSender(input: NewAppointment & { waSenderId: string }, nowIso: string): Promise<BookResult>;

  /** True the first time a WhatsApp message id is seen. Meta can deliver a webhook twice. */
  markMessageProcessed(messageId: string): Promise<boolean>;
  getContact(senderId: string): Promise<Contact | null>;
  findContactByPhone(phone: string): Promise<Contact | null>;
  saveContact(contact: Contact): Promise<void>;

  countLoginFailures(sinceIso: string): Promise<number>;
  recordLoginFailure(): Promise<void>;
  /** A correct PIN resets the lockout count. */
  clearLoginFailures(): Promise<void>;
}
