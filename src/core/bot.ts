import { COPY, type Copy } from "./copy";
import type { Repo } from "./repo";
import { BOOKING_DAYS, BOOKING_SEARCH_DAYS, bookableTimes, closedReason, groupByDate } from "./slots";
import { addDays, daysBetween, isSlotBoundary, isValidDate, istanbulDate, istanbulTime, toIso } from "./time";
import type { Appointment, Locale } from "./types";

/**
 * The WhatsApp booking bot, as a pure engine: an inbound event goes in, at most one reply comes out.
 *
 * Rules
 * • Two taps to book: pick a day, pick a time. List row ids carry the date and time
 *   ("t:2026-11-30T14:30"), so an old message stays tappable and no session state can go stale.
 * • The bot speaks first once per conversation (6+ quiet hours start a new one). Other chat,
 *   voice notes and photos are left to the barber, who sees them in the WhatsApp Business app.
 * • Explicit requests always get an answer: a tap on a bot message, or a booking keyword.
 * • When the barber writes to a customer by hand, the bot makes no unprompted reply for 30 minutes.
 * • One reply per customer message. Notices ("that time was just taken") ride in the next list's text.
 * • Webhooks are processed at most once per message id.
 * • "verilerimi sil" (delete my data) asks once, then erases the customer's bookings and contact.
 */

export const CONVERSATION_GAP_HOURS = 6;
export const TAKEOVER_MINUTES = 30;
const MAX_LIST_ROWS = 10;

export type MessageContent =
  | { type: "text"; text: string }
  | { type: "reply"; id: string; title: string }
  | { type: "media"; mediaType: string };

export type InboundEvent =
  | {
      kind: "message";
      messageId: string;
      senderId: string;
      phone: string | null;
      name: string | null;
      content: MessageContent;
    }
  | {
      /** The barber sent a message from his own WhatsApp Business app (coexistence echo). */
      kind: "echo";
      messageId: string;
      customerId: string | null;
      customerPhone: string | null;
    };

export interface ListRow {
  id: string;
  title: string;
  description?: string;
}

export type OutboundMessage =
  | { type: "text"; body: string }
  | { type: "buttons"; body: string; footer?: string; buttons: { id: string; title: string }[] }
  | { type: "list"; body: string; footer?: string; button: string; sections: { title: string; rows: ListRow[] }[] };

export interface BotReply {
  senderId: string;
  phone: string | null;
  message: OutboundMessage;
}

/** Why the bot did or did not answer. The demo explains it on screen; the server logs it. */
export type BotOutcome = "replied" | "quiet" | "paused" | "takeover" | "duplicate";

export interface BotResult {
  outcome: BotOutcome;
  replies: BotReply[];
}

interface Ctx {
  repo: Repo;
  copy: Copy;
  now: Date;
  today: string;
  senderId: string;
  phone: string | null;
  name: string | null;
}

export async function handleEvent(
  repo: Repo,
  event: InboundEvent,
  options: { locale: Locale; now?: Date },
): Promise<BotResult> {
  const now = options.now ?? new Date();
  if (!(await repo.markMessageProcessed(event.messageId, event.kind))) return { outcome: "duplicate", replies: [] };
  if (event.kind === "echo") return handleEcho(repo, event, now);

  const previous =
    (await repo.getContact(event.senderId)) ?? (event.phone ? await repo.findContactByPhone(event.phone) : null);
  const lastInbound = previous?.lastInboundAt ? Date.parse(previous.lastInboundAt) : null;
  const newConversation = lastInbound === null || now.getTime() - lastInbound > CONVERSATION_GAP_HOURS * 3_600_000;
  const phone = event.phone ?? previous?.phone ?? null;
  const name = event.name ?? previous?.name ?? null;
  const pausedUntil = previous?.pausedUntil ?? null;

  await repo.saveContact({ senderId: event.senderId, phone, name, lastInboundAt: now.toISOString(), pausedUntil });

  const ctx: Ctx = { repo, copy: COPY[options.locale], now, today: istanbulDate(now), senderId: event.senderId, phone, name };
  const { content } = event;
  const barberInChat = pausedUntil !== null && Date.parse(pausedUntil) > now.getTime();
  const wantsDeletion = content.type === "text" && hasKeyword(content.text, ctx.copy.bot.forgetKeywords);
  const explicit = wantsDeletion || content.type === "reply" || (content.type === "text" && hasKeyword(content.text, ctx.copy.bot.keywords));

  if (!explicit) {
    if (barberInChat) return { outcome: "paused", replies: [] };
    if (!newConversation) return { outcome: "quiet", replies: [] };
  }

  const message = wantsDeletion
    ? deletionPrompt(ctx)
    : content.type === "reply"
      ? await onTap(ctx, content.id)
      : await entry(ctx, newConversation && !barberInChat);
  return { outcome: "replied", replies: [{ senderId: ctx.senderId, phone: ctx.phone, message }] };
}

async function handleEcho(repo: Repo, event: Extract<InboundEvent, { kind: "echo" }>, now: Date): Promise<BotResult> {
  const contact =
    (event.customerId ? await repo.getContact(event.customerId) : null) ??
    (event.customerPhone ? await repo.findContactByPhone(event.customerPhone) : null);
  const senderId = contact?.senderId ?? event.customerId ?? event.customerPhone;
  if (senderId) {
    await repo.saveContact({
      senderId,
      phone: contact?.phone ?? event.customerPhone ?? null,
      name: contact?.name ?? null,
      lastInboundAt: contact?.lastInboundAt ?? null,
      pausedUntil: new Date(now.getTime() + TAKEOVER_MINUTES * 60_000).toISOString(),
    });
  }
  return { outcome: "takeover", replies: [] };
}

/** "verilerimi sil" or a tap on its confirmation. The server gives these their own reply budget. */
export function isDeletionRequest(event: InboundEvent, locale: Locale): boolean {
  if (event.kind !== "message") return false;
  const { content } = event;
  if (content.type === "reply") return content.id.startsWith("fgt:");
  return content.type === "text" && hasKeyword(content.text, COPY[locale].bot.forgetKeywords);
}

/** Lower-case and strip Turkish accents so "İPTAL", "iptal" and "Değiştir" all match. */
export function foldText(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function hasKeyword(text: string, keywords: string[]): boolean {
  const folded = foldText(text);
  return keywords.some((k) => folded.includes(k));
}

function paragraphs(parts: Array<string | null | undefined>): string {
  return parts.filter(Boolean).join("\n\n");
}

function firstName(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first.slice(0, 30) : null;
}

/** Start of a conversation: show the customer's booking, or the open days. */
async function entry(ctx: Ctx, greet: boolean, notice?: string): Promise<OutboundMessage> {
  const intro = [greet ? ctx.copy.bot.greeting(firstName(ctx.name)) : null, notice ?? null];
  const active = await ctx.repo.findActiveBooking(ctx.senderId, ctx.now.toISOString());
  return active ? bookingCard(ctx, active, intro) : dayList(ctx, intro);
}

async function loadDays(ctx: Ctx, from: string, to: string) {
  const [settings, closures, appointments] = await Promise.all([
    ctx.repo.getSettings(),
    ctx.repo.listClosures(from, to),
    ctx.repo.listConfirmed(toIso(from, "00:00"), toIso(addDays(to, 1), "00:00")),
  ]);
  return { settings, closures: new Set(closures), byDate: groupByDate(appointments) };
}

/** Step 1: the next open days that still have free times. */
async function dayList(ctx: Ctx, intro: Array<string | null>): Promise<OutboundMessage> {
  const { copy, today, now } = ctx;
  const last = addDays(today, BOOKING_SEARCH_DAYS - 1);
  const { settings, closures, byDate } = await loadDays(ctx, today, last);

  const rows: ListRow[] = [];
  for (let i = 0; i < BOOKING_SEARCH_DAYS && rows.length < BOOKING_DAYS; i++) {
    const date = addDays(today, i);
    const free = bookableTimes(date, settings, byDate.get(date) ?? [], now, closedReason(date, settings, closures));
    if (free.length) rows.push({ id: `d:${date}`, title: copy.relativeDay(date, today), description: copy.bot.freeCount(free.length) });
  }

  if (!rows.length) return { type: "text", body: paragraphs([...intro, copy.bot.noAvailability]) };
  return {
    type: "list",
    body: paragraphs([...intro, copy.bot.pickDay]),
    footer: copy.bot.dayListFooter,
    button: copy.bot.dayListButton,
    sections: [{ title: copy.bot.daySection, rows }],
  };
}

/** Step 2: every free time of the day in the text, and up to 10 tappable rows. */
async function timeList(ctx: Ctx, date: string, offset: number, notice?: string): Promise<OutboundMessage> {
  const { copy, today, now } = ctx;
  if (!isValidDate(date) || date < today || daysBetween(today, date) >= BOOKING_SEARCH_DAYS) {
    return dayList(ctx, [copy.bot.dayUnavailable]);
  }
  const { settings, closures, byDate } = await loadDays(ctx, date, date);
  const closed = closedReason(date, settings, closures);
  if (closed) return dayList(ctx, [copy.bot.dayUnavailable]);
  const free = bookableTimes(date, settings, byDate.get(date) ?? [], now, closed);
  if (!free.length) return dayList(ctx, [copy.bot.dayFull(copy.dayLong(date))]);

  const start = offset > 0 && offset < free.length ? offset : 0;
  const rest = free.slice(start);
  const shown = rest.length <= MAX_LIST_ROWS ? rest : rest.slice(0, MAX_LIST_ROWS - 1);
  const rows: ListRow[] = shown.map((time) => ({ id: `t:${date}T${time}`, title: time }));
  if (shown.length < rest.length) {
    rows.push({
      id: `n:${date}:${start + shown.length}`,
      title: copy.bot.moreTimes,
      description: copy.bot.moreTimesDescription(rest.length - shown.length),
    });
  }
  return {
    type: "list",
    body: paragraphs([
      notice,
      `📅 ${copy.relativeDay(date, today)}\n${copy.bot.freeTimesLine(free.join(", "))}`,
      copy.bot.pickTime,
    ]),
    button: copy.bot.timeListButton,
    sections: [{ title: copy.bot.timeSection, rows }],
  };
}

async function onTap(ctx: Ctx, id: string): Promise<OutboundMessage> {
  if (id.startsWith("d:")) return timeList(ctx, id.slice(2), 0);
  if (id.startsWith("n:")) {
    const [, date, offset] = id.split(":");
    return timeList(ctx, date ?? "", Number(offset) || 0);
  }
  if (id.startsWith("t:")) {
    const [date, time] = id.slice(2).split("T");
    return book(ctx, date ?? "", time ?? "");
  }
  if (id === "chg") return dayList(ctx, [ctx.copy.bot.changeIntro]);
  if (id.startsWith("cxl:")) return cancel(ctx, id.slice(4));
  if (id === "fgt:yes") return forget(ctx);
  if (id === "fgt:no") return entry(ctx, false, ctx.copy.bot.forgetKept);
  return entry(ctx, false);
}

/** The privacy notice promises deletion on request: the customer asks here and confirms with one tap. */
function deletionPrompt(ctx: Ctx): OutboundMessage {
  const { copy } = ctx;
  return {
    type: "buttons",
    body: copy.bot.forgetPrompt,
    buttons: [
      { id: "fgt:yes", title: copy.bot.forgetYes },
      { id: "fgt:no", title: copy.bot.forgetNo },
    ],
  };
}

async function forget(ctx: Ctx): Promise<OutboundMessage> {
  await ctx.repo.forgetSender(ctx.senderId, ctx.phone);
  return { type: "text", body: ctx.copy.bot.forgotten };
}

/** Step 3: atomic booking. The unique index on confirmed slots settles any race. */
async function book(ctx: Ctx, date: string, time: string): Promise<OutboundMessage> {
  const { repo, copy, now } = ctx;
  if (!isValidDate(date) || !isSlotBoundary(time)) return entry(ctx, false);

  const startIso = toIso(date, time);
  const active = await repo.findActiveBooking(ctx.senderId, now.toISOString());
  if (active && active.startTime === startIso) return confirmation(ctx, active, [], copy.bot.alreadyYours);

  const { settings, closures, byDate } = await loadDays(ctx, date, date);
  const appointments = byDate.get(date) ?? [];
  const free = bookableTimes(date, settings, appointments, now, closedReason(date, settings, closures));
  if (!free.includes(time)) {
    const taken = appointments.some((a) => a.startTime === startIso);
    return timeList(ctx, date, 0, taken ? copy.bot.slotTaken(time) : copy.bot.slotUnavailable(time));
  }

  const result = await repo.bookForSender(
    {
      startTime: startIso,
      customerName: ctx.name?.trim().slice(0, 100) || copy.bot.defaultCustomerName,
      customerPhone: ctx.phone,
      waSenderId: ctx.senderId,
      type: "BOOKING",
      source: "WHATSAPP",
    },
    now.toISOString(),
  );
  if (!result.ok) return timeList(ctx, date, 0, copy.bot.slotTaken(time));
  return confirmation(ctx, result.appointment, result.replaced);
}

function manageButtons(copy: Copy, appointmentId: string) {
  return [
    { id: "chg", title: copy.bot.changeButton },
    { id: `cxl:${appointmentId}`, title: copy.bot.cancelButton },
  ];
}

function label(copy: Copy, appointment: Appointment) {
  const at = new Date(appointment.startTime);
  return copy.dateTime(istanbulDate(at), istanbulTime(at));
}

function confirmation(ctx: Ctx, appointment: Appointment, replaced: Appointment[], notice?: string): OutboundMessage {
  const { copy } = ctx;
  const at = new Date(appointment.startTime);
  return {
    type: "buttons",
    body: paragraphs([
      notice ?? copy.bot.confirmedTitle,
      copy.bot.confirmedLines(copy.dayLong(istanbulDate(at)), istanbulTime(at)),
      replaced[0] ? copy.bot.replacedNote(label(copy, replaced[0])) : null,
      copy.bot.manageHint,
    ]),
    buttons: manageButtons(copy, appointment.id),
  };
}

function bookingCard(ctx: Ctx, appointment: Appointment, intro: Array<string | null>): OutboundMessage {
  const { copy } = ctx;
  return {
    type: "buttons",
    body: paragraphs([...intro, copy.bot.activeBooking(label(copy, appointment)), copy.bot.manageHint]),
    buttons: manageButtons(copy, appointment.id),
  };
}

async function cancel(ctx: Ctx, appointmentId: string): Promise<OutboundMessage> {
  const { repo, copy, now } = ctx;
  const appointment = await repo.getAppointment(appointmentId);
  const owned = appointment && appointment.type === "BOOKING" && appointment.waSenderId === ctx.senderId;
  if (!appointment || !owned) return entry(ctx, false);
  if (appointment.status !== "CONFIRMED") return entry(ctx, false, copy.bot.alreadyCancelled);
  if (Date.parse(appointment.startTime) <= now.getTime()) return entry(ctx, false);

  await repo.cancelAppointment(appointmentId);
  return dayList(ctx, [copy.bot.cancelled(label(copy, appointment))]);
}
