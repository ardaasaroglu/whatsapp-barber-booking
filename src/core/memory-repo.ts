import type { BookResult, CreateResult, Repo } from "./repo";
import { DEFAULT_SETTINGS, type Appointment, type Contact, type NewAppointment, type Settings } from "./types";

const iso = (value: string) => new Date(value).toISOString();
const copyOf = <T extends object>(value: T): T => ({ ...value });

/** In-memory Repo for the browser demo and tests. Same rules as the Postgres schema. */
export class MemoryRepo implements Repo {
  private settings: Settings = { ...DEFAULT_SETTINGS, closedWeekdays: [...DEFAULT_SETTINGS.closedWeekdays] };
  private closures = new Set<string>();
  private appointments: Appointment[] = [];
  private contacts = new Map<string, Contact>();
  private processed = new Set<string>();
  private loginFailures: string[] = [];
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
    for (const old of replaced) old.status = "CANCELLED";
    const appointment = this.insert(input);
    this.changed();
    return { ok: true, appointment: copyOf(appointment), replaced: replaced.map(copyOf) };
  }

  async markMessageProcessed(messageId: string) {
    if (this.processed.has(messageId)) return false;
    this.processed.add(messageId);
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

  async countLoginFailures(sinceIso: string) {
    const since = iso(sinceIso);
    return this.loginFailures.filter((at) => at >= since).length;
  }

  async recordLoginFailure() {
    this.loginFailures.push(new Date().toISOString());
  }

  async clearLoginFailures() {
    this.loginFailures = [];
  }
}
