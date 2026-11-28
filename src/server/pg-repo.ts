import { LOG_KINDS, RETENTION_DAYS, type Activity, type BookResult, type CreateResult, type LogKind, type MessageKind, type Repo } from "@/core/repo";
import { DEFAULT_SETTINGS, type Appointment, type Contact, type NewAppointment, type Settings } from "@/core/types";
import type { Sql } from "./db";

type Row = Record<string, unknown>;

const COLUMNS = "id, start_time, customer_name, customer_phone, wa_sender_id, type, source, status, created_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const iso = (value: unknown) => (value instanceof Date ? value : new Date(String(value))).toISOString();
const isoOrNull = (value: unknown) => (value == null ? null : iso(value));
const textOrNull = (value: unknown) => (value == null ? null : String(value));
const intArray = (values: number[]) => `{${values.map((v) => Math.trunc(v)).join(",")}}`;

function toAppointment(r: Row): Appointment {
  return {
    id: String(r.id),
    startTime: iso(r.start_time),
    customerName: String(r.customer_name ?? ""),
    customerPhone: textOrNull(r.customer_phone),
    waSenderId: textOrNull(r.wa_sender_id),
    type: r.type as Appointment["type"],
    source: r.source as Appointment["source"],
    status: r.status as Appointment["status"],
    createdAt: iso(r.created_at),
  };
}

function toContact(r: Row): Contact {
  return {
    senderId: String(r.sender_id),
    phone: textOrNull(r.phone),
    name: textOrNull(r.name),
    lastInboundAt: isoOrNull(r.last_inbound_at),
    pausedUntil: isoOrNull(r.paused_until),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "23505";
}

/** Postgres implementation of the storage contract. Works with Neon and PGlite. */
export class PgRepo implements Repo {
  constructor(private readonly sql: Sql) {}

  async getSettings(): Promise<Settings> {
    const [r] = await this.sql("SELECT open_time, close_time, closed_weekdays FROM shop_settings WHERE id = 1");
    if (!r) return { ...DEFAULT_SETTINGS, closedWeekdays: [...DEFAULT_SETTINGS.closedWeekdays] };
    return {
      openTime: String(r.open_time),
      closeTime: String(r.close_time),
      closedWeekdays: (r.closed_weekdays as unknown[]).map(Number),
    };
  }

  async saveSettings(s: Settings) {
    await this.sql(
      `INSERT INTO shop_settings (id, open_time, close_time, closed_weekdays, updated_at)
       VALUES (1, $1, $2, $3::int[], NOW())
       ON CONFLICT (id) DO UPDATE SET open_time = EXCLUDED.open_time, close_time = EXCLUDED.close_time,
         closed_weekdays = EXCLUDED.closed_weekdays, updated_at = NOW()`,
      [s.openTime, s.closeTime, intArray(s.closedWeekdays)],
    );
  }

  async listClosures(fromDate: string, toDate: string) {
    const rows = await this.sql(
      "SELECT closed_date::text AS d FROM shop_closures WHERE closed_date BETWEEN $1::date AND $2::date ORDER BY closed_date",
      [fromDate, toDate],
    );
    return rows.map((r) => String(r.d));
  }

  async setClosure(date: string, closed: boolean) {
    if (closed) await this.sql("INSERT INTO shop_closures (closed_date) VALUES ($1::date) ON CONFLICT DO NOTHING", [date]);
    else await this.sql("DELETE FROM shop_closures WHERE closed_date = $1::date", [date]);
  }

  async listConfirmed(fromIso: string, toIso: string) {
    const rows = await this.sql(
      `SELECT ${COLUMNS} FROM appointments
       WHERE status = 'CONFIRMED' AND start_time >= $1::timestamptz AND start_time < $2::timestamptz
       ORDER BY start_time`,
      [fromIso, toIso],
    );
    return rows.map(toAppointment);
  }

  async getAppointment(id: string) {
    if (!UUID_RE.test(id)) return null;
    const [r] = await this.sql(`SELECT ${COLUMNS} FROM appointments WHERE id = $1::uuid`, [id]);
    return r ? toAppointment(r) : null;
  }

  async createAppointment(a: NewAppointment): Promise<CreateResult> {
    try {
      const [r] = await this.sql(
        `INSERT INTO appointments (start_time, customer_name, customer_phone, wa_sender_id, type, source)
         VALUES ($1::timestamptz, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
        [a.startTime, a.customerName.slice(0, 100), a.customerPhone?.slice(0, 25) ?? null, a.waSenderId, a.type, a.source],
      );
      return { ok: true, appointment: toAppointment(r) };
    } catch (error) {
      if (isUniqueViolation(error)) return { ok: false, reason: "TAKEN" };
      throw error;
    }
  }

  async createBlocks(startTimes: string[]) {
    if (!startTimes.length) return 0;
    const values = startTimes.map((_, i) => `($${i + 1}::timestamptz, '', 'BLOCKED', 'BARBER')`).join(", ");
    const rows = await this.sql(
      `INSERT INTO appointments (start_time, customer_name, type, source) VALUES ${values}
       ON CONFLICT DO NOTHING RETURNING id`,
      startTimes,
    );
    return rows.length;
  }

  async cancelAppointment(id: string) {
    if (!UUID_RE.test(id)) return null;
    const [r] = await this.sql(
      `UPDATE appointments SET status = 'CANCELLED', cancelled_at = NOW()
       WHERE id = $1::uuid AND status = 'CONFIRMED' RETURNING ${COLUMNS}`,
      [id],
    );
    return r ? toAppointment(r) : null;
  }

  async findActiveBooking(senderId: string, nowIso: string) {
    const [r] = await this.sql(
      `SELECT ${COLUMNS} FROM appointments
       WHERE wa_sender_id = $1 AND type = 'BOOKING' AND status = 'CONFIRMED' AND start_time > $2::timestamptz
       ORDER BY start_time LIMIT 1`,
      [senderId, nowIso],
    );
    return r ? toAppointment(r) : null;
  }

  /**
   * One statement, so it is atomic: cancel the customer's other future bookings and insert the
   * new one. If the slot was taken a second earlier, the unique index rejects the insert and
   * the whole statement rolls back, so the old booking survives.
   */
  async bookForSender(a: NewAppointment & { waSenderId: string }, nowIso: string): Promise<BookResult> {
    try {
      const rows = await this.sql(
        `WITH replaced AS (
           UPDATE appointments SET status = 'CANCELLED', cancelled_at = NOW()
           WHERE wa_sender_id = $4 AND type = 'BOOKING' AND status = 'CONFIRMED'
             AND start_time > $7::timestamptz AND start_time <> $1::timestamptz
           RETURNING ${COLUMNS}
         ), inserted AS (
           INSERT INTO appointments (start_time, customer_name, customer_phone, wa_sender_id, type, source)
           VALUES ($1::timestamptz, $2, $3, $4, $5, $6)
           RETURNING ${COLUMNS}
         )
         SELECT 'inserted' AS kind, ${COLUMNS} FROM inserted
         UNION ALL
         SELECT 'replaced' AS kind, ${COLUMNS} FROM replaced`,
        [a.startTime, a.customerName.slice(0, 100), a.customerPhone?.slice(0, 25) ?? null, a.waSenderId, a.type, a.source, nowIso],
      );
      const inserted = rows.find((r) => r.kind === "inserted");
      if (!inserted) throw new Error("bookForSender: insert returned no row");
      return {
        ok: true,
        appointment: toAppointment(inserted),
        replaced: rows.filter((r) => r.kind === "replaced").map(toAppointment),
      };
    } catch (error) {
      if (isUniqueViolation(error)) return { ok: false, reason: "TAKEN" };
      throw error;
    }
  }

  async markMessageProcessed(messageId: string, kind: MessageKind = "message") {
    const rows = await this.sql(
      "INSERT INTO wa_processed_messages (message_id, kind) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING message_id",
      [messageId.slice(0, 128), kind],
    );
    return rows.length > 0;
  }

  async getContact(senderId: string) {
    const [r] = await this.sql("SELECT * FROM wa_contacts WHERE sender_id = $1", [senderId]);
    return r ? toContact(r) : null;
  }

  async findContactByPhone(phone: string) {
    const [r] = await this.sql("SELECT * FROM wa_contacts WHERE phone = $1 ORDER BY updated_at DESC LIMIT 1", [phone]);
    return r ? toContact(r) : null;
  }

  async saveContact(c: Contact) {
    await this.sql(
      `INSERT INTO wa_contacts (sender_id, phone, name, last_inbound_at, paused_until, updated_at)
       VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, NOW())
       ON CONFLICT (sender_id) DO UPDATE SET phone = EXCLUDED.phone, name = EXCLUDED.name,
         last_inbound_at = EXCLUDED.last_inbound_at, paused_until = EXCLUDED.paused_until, updated_at = NOW()`,
      [c.senderId.slice(0, 64), c.phone?.slice(0, 25) ?? null, c.name?.slice(0, 100) ?? null, c.lastInboundAt, c.pausedUntil],
    );
  }

  /** One statement, so it is atomic: the customer's bookings and contact row go together. */
  async forgetSender(senderId: string, phone: string | null) {
    const [r] = await this.sql(
      `WITH bookings AS (
         DELETE FROM appointments WHERE type = 'BOOKING' AND (wa_sender_id = $1 OR customer_phone = $2) RETURNING 1
       ), contacts AS (
         DELETE FROM wa_contacts WHERE sender_id = $1 OR phone = $2 RETURNING 1
       )
       SELECT (SELECT COUNT(*) FROM bookings)::int AS n, (SELECT COUNT(*) FROM contacts)::int AS c`,
      [senderId, phone],
    );
    return Number(r?.n ?? 0);
  }

  /** INSERT ... ON CONFLICT DO UPDATE locks the row, so concurrent hits on one key queue and each gets its own count. */
  async hit(key: string, expiresAtIso: string) {
    const [r] = await this.sql(
      `INSERT INTO rate_limits (key, hits, expires_at) VALUES ($1, 1, $2::timestamptz)
       ON CONFLICT (key) DO UPDATE SET hits = rate_limits.hits + 1
       RETURNING hits`,
      [key.slice(0, 160), expiresAtIso],
    );
    return Number(r?.hits ?? 0);
  }

  async countHits(key: string) {
    const [r] = await this.sql("SELECT hits FROM rate_limits WHERE key = $1", [key.slice(0, 160)]);
    return Number(r?.hits ?? 0);
  }

  async clearHits(key: string) {
    await this.sql("DELETE FROM rate_limits WHERE key = $1", [key.slice(0, 160)]);
  }

  async log(kind: LogKind, detail?: string) {
    await this.sql("INSERT INTO app_log (kind, detail) VALUES ($1, $2)", [kind, detail?.slice(0, 300) ?? null]);
  }

  async activity(sinceIso: string, monthStartIso: string): Promise<Activity> {
    const [totals] = await this.sql(
      `SELECT
         (SELECT COUNT(*) FROM appointments WHERE type = 'BOOKING' AND source = 'WHATSAPP' AND created_at > $1::timestamptz)::int AS bookings_whatsapp,
         (SELECT COUNT(*) FROM appointments WHERE type = 'BOOKING' AND source = 'BARBER' AND created_at > $1::timestamptz)::int AS bookings_manual,
         (SELECT COUNT(*) FROM appointments WHERE type = 'BOOKING' AND status = 'CANCELLED' AND cancelled_at > $1::timestamptz)::int AS cancellations,
         (SELECT COUNT(*) FROM wa_processed_messages WHERE kind = 'message' AND processed_at > $1::timestamptz)::int AS messages_in,
         (SELECT COUNT(*) FROM app_log WHERE kind = 'wa_sent' AND at > $2::timestamptz)::int AS sent_this_month`,
      [sinceIso, monthStartIso],
    );
    const kinds = await this.sql("SELECT kind, COUNT(*)::int AS n FROM app_log WHERE at > $1::timestamptz GROUP BY kind", [sinceIso]);
    const problems = await this.sql(
      `SELECT at, kind, detail FROM app_log
       WHERE kind IN ('error', 'wa_failed') AND at > $1::timestamptz ORDER BY at DESC LIMIT 3`,
      [sinceIso],
    );
    const counts = Object.fromEntries(LOG_KINDS.map((k) => [k, 0])) as Record<LogKind, number>;
    for (const r of kinds) if (LOG_KINDS.includes(r.kind as LogKind)) counts[r.kind as LogKind] = Number(r.n);
    return {
      bookingsWhatsApp: Number(totals?.bookings_whatsapp ?? 0),
      bookingsManual: Number(totals?.bookings_manual ?? 0),
      cancellations: Number(totals?.cancellations ?? 0),
      messagesIn: Number(totals?.messages_in ?? 0),
      counts,
      sentThisMonth: Number(totals?.sent_this_month ?? 0),
      latestProblems: problems.map((r) => ({ at: iso(r.at), kind: r.kind as LogKind, detail: String(r.detail ?? "") })),
    };
  }

  async prune(nowIso: string) {
    const [r] = await this.sql(
      `WITH old_log AS (
         DELETE FROM app_log WHERE at < $1::timestamptz - make_interval(days => $2) RETURNING 1
       ), old_ids AS (
         DELETE FROM wa_processed_messages WHERE processed_at < $1::timestamptz - make_interval(days => $3) RETURNING 1
       ), old_limits AS (
         DELETE FROM rate_limits WHERE expires_at < $1::timestamptz RETURNING 1
       ), old_closed AS (
         DELETE FROM appointments WHERE type = 'BLOCKED' AND start_time < $1::timestamptz - make_interval(days => $4) RETURNING 1
       )
       SELECT ((SELECT COUNT(*) FROM old_log) + (SELECT COUNT(*) FROM old_ids)
             + (SELECT COUNT(*) FROM old_limits) + (SELECT COUNT(*) FROM old_closed))::int AS n`,
      [nowIso, RETENTION_DAYS.log, RETENTION_DAYS.messageIds, RETENTION_DAYS.pastClosedTime],
    );
    return Number(r?.n ?? 0);
  }
}
