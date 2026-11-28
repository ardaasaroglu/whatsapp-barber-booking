import type { Activity } from "./repo";

/** Meta's free service messages per business number per month (since October 2026). */
export const WHATSAPP_FREE_PER_MONTH = 1000;
/** Warn when the month's WhatsApp messages pass this share of the free tier. */
const WARN_SHARE = 0.8;

export interface ReportInput {
  shopName: string;
  now: Date;
  database: { ok: true; ms: number } | { ok: false; error: string };
  /** "off" until WhatsApp is configured. */
  whatsapp: { state: "ok" } | { state: "off" } | { state: "failed"; error: string };
  /** Null when the database could not be read. */
  activity: Activity | null;
}

const day = (now: Date) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Istanbul" }).format(now);
const time = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(new Date(iso));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The daily Telegram report: health, the last 24 hours in numbers, problems, and the WhatsApp
 * free tier. It arrives every morning, so silence itself means the server or the cron is down.
 */
export function buildDailyReport(input: ReportInput): { text: string; problems: number } {
  const { database, whatsapp, activity: a } = input;
  const problems: string[] = [];
  const lines: string[] = [];

  lines.push("Health");
  if (database.ok) lines.push(`• Database: OK (${database.ms} ms)`);
  else {
    lines.push(`• Database: FAILED, ${database.error}`);
    problems.push("database");
  }
  if (whatsapp.state === "ok") lines.push("• WhatsApp: OK");
  else if (whatsapp.state === "off") lines.push("• WhatsApp: not connected yet");
  else {
    lines.push(`• WhatsApp: FAILED, ${whatsapp.error}`);
    problems.push("whatsapp");
  }

  if (a) {
    const bookings = a.bookingsWhatsApp + a.bookingsManual;
    lines.push("", "Last 24 hours");
    lines.push(
      `• Bookings: ${bookings} new` +
        (bookings ? ` (${a.bookingsWhatsApp} WhatsApp, ${a.bookingsManual} by hand)` : "") +
        `, ${a.cancellations} cancelled`,
    );
    lines.push(
      `• Bot: ${plural(a.messagesIn, "message")} in, ${plural(a.counts.wa_sent, "reply", "replies")} sent, ${a.counts.wa_failed} failed` +
        (a.counts.wa_limited ? `, ${plural(a.counts.wa_limited, "customer")} hit the monthly reply cap` : ""),
    );
    lines.push(
      `• Sign-ins: ${a.counts.signin ? plural(a.counts.signin, "new device") : "none"}` +
        (a.counts.signin_failed ? `, ${plural(a.counts.signin_failed, "wrong PIN")}` : ""),
    );
    const failures = a.counts.error + a.counts.wa_failed;
    if (!failures) lines.push("• Errors: none");
    else {
      problems.push("errors");
      lines.push(`• Errors: ${failures}. Latest:`);
      for (const p of a.latestProblems) lines.push(`   ${time(p.at)} ${p.kind === "wa_failed" ? "send failed: " : ""}${p.detail}`);
    }

    const share = a.sentThisMonth / WHATSAPP_FREE_PER_MONTH;
    lines.push("", "This month");
    lines.push(`• WhatsApp messages: ${a.sentThisMonth} of ${WHATSAPP_FREE_PER_MONTH.toLocaleString("en-US")} free (${Math.round(share * 100)}%)`);
    if (share >= WARN_SHARE) {
      problems.push("free tier");
      lines.push("  Close to the free limit: add a payment method to the WhatsApp account, or replies stop at the limit.");
    }
  } else {
    lines.push("", "Activity: unavailable while the database is down.");
  }

  const head = problems.length
    ? `⚠️ ${input.shopName} · ${day(input.now)} · ${plural(problems.length, "problem")}`
    : `✅ ${input.shopName} · ${day(input.now)} · all good`;
  return { text: [head, "", ...lines].join("\n"), problems: problems.length };
}
