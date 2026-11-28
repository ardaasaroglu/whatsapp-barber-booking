import { LOG_KINDS, RETENTION_DAYS, type Activity, type BookResult, type CreateResult, type LogKind, type MessageKind, type Repo } from "./repo";
import { DEFAULT_SETTINGS, type Appointment, type Contact, type NewAppointment, type Settings } from "./types";

const iso = (value: string) => new Date(value).toISOString();
const copyOf = <T extends object>(value: T): T => ({ ...value });

/** In-memory Repo for the browser demo and tests. Same rules as the Postgres schema. */
export class MemoryRepo implements Repo {
  private settings: Settings = { ...DEFAULT_SETTINGS, closedWeekdays: [...DEFAULT_SETTINGS.closedWeekdays] };
  private closures = new Set<string>();
  private appointments: Appointment[] = [];
  private contacts = new Map<string, Contact>();
  private processed = new Map<string, { at: string; kind: MessageKind }>();
  private limits = new Map<string, { hits: number; expiresAt: string }>();
  private cancelledAt = new Map<string, string>();
  private logLines: { at: string; kind: LogKind; detail: string }[] = [];
  private listeners = new Set<() => void>();
  private seq = 0;

  /** Lets the demo re-render the barber app the moment the bot changes something. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed() {
    for (const listener of this.listeners) listener();
  }

  private isTaken(startIso: string) {
    return this.appointments.some((a) => a.status === "CONFIRMED" && a.startTime === startIso);
  }

  private insert(input: NewAppointment): Appointment {
    this.seq += 1;
    const appointment: Appointment = {
      ...input,
      id: `mem-${this.seq}-${Math.random().toString(36).slice(2, 8)}`,
      startTime: iso(input.startTime),
      status: "CONFIRMED",
      createdAt: new Date().toISOString(),
    };
    this.appointments.push(appointment);
    return appointment;
  }

  async getSettings() {
    return { ...this.settings, closedWeekdays: [...this.settings.closedWeekdays] };
  }

  async saveSettings(settings: Settings) {
    this.settings = { ...settings, closedWeekdays: [...settings.closedWeekdays] };
    this.changed();
  }

  async listClosures(fromDate: string, toDate: string) {
    return [...this.closures].filter((d) => d >= fromDate && d <= toDate).sort();
  }

  async setClosure(date: string, closed: boolean) {
    if (closed) this.closures.add(date);
    else this.closures.delete(date);
    this.changed();
  }

  async listConfirmed(fromIso: string, toIso: string) {
    const from = iso(fromIso);
    const to = iso(toIso);
    return this.appointments
      .filter((a) => a.status === "CONFIRMED" && a.startTime >= from && a.startTime < to)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .map(copyOf);
  }

  async getAppointment(id: string) {
    const found = this.appointments.find((a) => a.id === id);
    return found ? copyOf(found) : null;
  }

  async createAppointment(input: NewAppointment): Promise<CreateResult> {
    if (this.isTaken(iso(input.startTime))) return { ok: false, reason: "TAKEN" };
    const appointment = this.insert(input);
    this.changed();
    return { ok: true, appointment: copyOf(appointment) };
  }

  async createBlocks(startTimes: string[]) {
    let inserted = 0;
    for (const start of startTimes) {
      if (this.isTaken(iso(start))) continue;
      this.insert({ startTime: start, customerName: "", customerPhone: null, waSenderId: null, type: "BLOCKED", source: "BARBER" });
      inserted += 1;
    }
    if (inserted) this.changed();
    return inserted;
  }

  async cancelAppointment(id: string) {
    const found = this.appointments.find((a) => a.id === id && a.status === "CONFIRMED");
    if (!found) return null;
    found.status = "CANCELLED";
    this.cancelledAt.set(found.id, new Date().toISOString());
    this.changed();
    return copyOf(found);
  }

  async findActiveBooking(senderId: string, nowIso: string) {
    const now = iso(nowIso);
    const next = this.appointments
      .filter((a) => a.status === "CONFIRMED" && a.type === "BOOKING" && a.waSenderId === senderId && a.startTime > now)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    return next ? copyOf(next) : null;
  }

  async bookForSender(input: NewAppointment & { waSenderId: string }, nowIso: string): Promise<BookResult> {
    const start = iso(input.startTime);
    const now = iso(nowIso);
    if (this.isTaken(start)) return { ok: false, reason: "TAKEN" };
    const replaced = this.appointments.filter(
      (a) =>
        a.status === "CONFIRMED" &&
        a.type === "BOOKING" &&
        a.waSenderId === input.waSenderId &&
        a.startTime > now &&
        a.startTime !== start,
    );
    for (const old of replaced) {
      old.status = "CANCELLED";
      this.cancelledAt.set(old.id, new Date().toISOString());
    }
    const appointment = this.insert(input);
    this.changed();
    return { ok: true, appointment: copyOf(appointment), replaced: replaced.map(copyOf) };
  }

  async markMessageProcessed(messageId: string, kind: MessageKind = "message") {
    if (this.processed.has(messageId)) return false;
    this.processed.set(messageId, { at: new Date().toISOString(), kind });
    return true;
  }

  async getContact(senderId: string) {
    const contact = this.contacts.get(senderId);
    return contact ? copyOf(contact) : null;
  }

  async findContactByPhone(phone: string) {
    for (const contact of this.contacts.values()) if (contact.phone === phone) return copyOf(contact);
    return null;
  }

  async saveContact(contact: Contact) {
    this.contacts.set(contact.senderId, copyOf(contact));
  }

  async forgetSender(senderId: string, phone: string | null) {
    const theirs = (a: Appointment) => a.type === "BOOKING" && (a.waSenderId === senderId || (phone !== null && a.customerPhone === phone));
    const gone = this.appointments.filter(theirs);
    for (const a of gone) this.cancelledAt.delete(a.id);
    this.appointments = this.appointments.filter((a) => !theirs(a));
    for (const [id, contact] of this.contacts) {
      if (id === senderId || (phone !== null && contact.phone === phone)) this.contacts.delete(id);
    }
    if (gone.length) this.changed();
    return gone.length;
  }

  async hit(key: string, expiresAtIso: string) {
    const counter = this.limits.get(key) ?? { hits: 0, expiresAt: iso(expiresAtIso) };
    counter.hits += 1;
    this.limits.set(key, counter);
    return counter.hits;
  }

  async countHits(key: string) {
    return this.limits.get(key)?.hits ?? 0;
  }

  async clearHits(key: string) {
    this.limits.delete(key);
  }

  async log(kind: LogKind, detail?: string) {
    this.logLines.push({ at: new Date().toISOString(), kind, detail: detail?.slice(0, 300) ?? "" });
  }

  async activity(sinceIso: string, monthStartIso: string): Promise<Activity> {
    const since = iso(sinceIso);
    const monthStart = iso(monthStartIso);
    const bookings = this.appointments.filter((a) => a.type === "BOOKING");
    const recent = this.logLines.filter((l) => l.at > since);
    const counts = Object.fromEntries(LOG_KINDS.map((k) => [k, recent.filter((l) => l.kind === k).length])) as Record<LogKind, number>;
    return {
      bookingsWhatsApp: bookings.filter((a) => a.source === "WHATSAPP" && a.createdAt > since).length,
      bookingsManual: bookings.filter((a) => a.source === "BARBER" && a.createdAt > since).length,
      cancellations: bookings.filter((a) => a.status === "CANCELLED" && (this.cancelledAt.get(a.id) ?? "") > since).length,
      messagesIn: [...this.processed.values()].filter((p) => p.kind === "message" && p.at > since).length,
      counts,
      sentThisMonth: this.logLines.filter((l) => l.kind === "wa_sent" && l.at > monthStart).length,
      latestProblems: recent
        .filter((l) => l.kind === "error" || l.kind === "wa_failed")
        .reverse()
        .slice(0, 3)
        .map((l) => ({ ...l })),
    };
  }

  async prune(nowIso: string) {
    const now = new Date(nowIso).getTime();
    const before = (days: number) => new Date(now - days * 86_400_000).toISOString();
    let removed = 0;
    const keep = <T>(items: T[], ok: (item: T) => boolean) => {
      const kept = items.filter(ok);
      removed += items.length - kept.length;
      return kept;
    };
    this.logLines = keep(this.logLines, (l) => l.at >= before(RETENTION_DAYS.log));
    this.appointments = keep(this.appointments, (a) => a.type !== "BLOCKED" || a.startTime >= before(RETENTION_DAYS.pastClosedTime));
    for (const [id, p] of this.processed) {
      if (p.at < before(RETENTION_DAYS.messageIds)) {
        this.processed.delete(id);
        removed += 1;
      }
    }
    for (const [key, counter] of this.limits) {
      if (counter.expiresAt < new Date(now).toISOString()) {
        this.limits.delete(key);
        removed += 1;
      }
    }
    return removed;
  }
}
