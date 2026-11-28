import type { Appointment, Contact, NewAppointment, Settings } from "./types";

export type CreateResult = { ok: true; appointment: Appointment } | { ok: false; reason: "TAKEN" };

export type BookResult =
  | { ok: true; appointment: Appointment; replaced: Appointment[] }
  | { ok: false; reason: "TAKEN" };

/**
 * What the app writes to its own small log: failures, and the counts the daily report needs.
 * wa_limited: a customer used up this month's bot replies (logged once per customer and month).
 */
export type LogKind = "error" | "signin" | "signin_failed" | "wa_sent" | "wa_failed" | "wa_limited";
export const LOG_KINDS: LogKind[] = ["error", "signin", "signin_failed", "wa_sent", "wa_failed", "wa_limited"];

/** A processed WhatsApp delivery: a customer's message, or an echo of one the barber sent by hand. */
export type MessageKind = "message" | "echo";

/** One day in numbers, for the daily report. Counts only: no names or phone numbers leave the database. */
export interface Activity {
  bookingsWhatsApp: number;
  bookingsManual: number;
  /** Bookings cancelled in the window: by the barber, the customer, or a time change. */
  cancellations: number;
  /** Customer messages the webhook received in the window. Echoes of the barber's own messages are not counted. */
  messagesIn: number;
  /** Log lines in the window, per kind. */
  counts: Record<LogKind, number>;
  /** WhatsApp messages sent since the month began: Meta's free tier counts these. */
  sentThisMonth: number;
  /** The latest failures in the window, newest first. */
  latestProblems: { at: string; kind: LogKind; detail: string }[];
}

/**
 * How long technical rows are kept. Bookings are kept: they are the shop's history (a customer can
 * still have theirs deleted). Rate-limit counters carry their own expiry.
 */
export const RETENTION_DAYS = { log: 45, messageIds: 30, pastClosedTime: 30 } as const;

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
  markMessageProcessed(messageId: string, kind?: MessageKind): Promise<boolean>;
  getContact(senderId: string): Promise<Contact | null>;
  findContactByPhone(phone: string): Promise<Contact | null>;
  saveContact(contact: Contact): Promise<void>;
  /**
   * Deletes a WhatsApp customer's bookings (every status, upcoming ones included) and contact row,
   * matched by sender id or phone. Returns how many bookings went.
   */
  forgetSender(senderId: string, phone: string | null): Promise<number>;

  /**
   * Adds one to a rate-limit counter and returns the new count in one atomic step, so parallel
   * requests can never all read the same old count. The key names the window; the row is
   * deleted by prune() after `expiresAtIso`.
   */
  hit(key: string, expiresAtIso: string): Promise<number>;
  /** The counter's current value, 0 when it does not exist. */
  countHits(key: string): Promise<number>;
  clearHits(key: string): Promise<void>;

  /** Adds a line to the app log. */
  log(kind: LogKind, detail?: string): Promise<void>;
  /** Counts for the daily report: activity since `sinceIso`, WhatsApp sends since `monthStartIso`. */
  activity(sinceIso: string, monthStartIso: string): Promise<Activity>;
  /** Deletes rows nobody needs any more (see RETENTION_DAYS, expired counters) and returns how many. Bookings stay. */
  prune(nowIso: string): Promise<number>;
}
