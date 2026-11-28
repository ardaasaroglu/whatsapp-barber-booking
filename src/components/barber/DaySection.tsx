"use client";

import { CalendarOff, Lock, MessageCircle, Plus } from "lucide-react";
import { agendaItems } from "@/core/agenda";
import type { Copy } from "@/core/copy";
import type { AgendaDay } from "@/core/service";
import type { DaySlot } from "@/core/slots";
import { weekdayOf } from "@/core/time";
import { cx } from "./shared";

export function DaySection({
  day,
  isToday,
  copy,
  frozen,
  freshIds,
  onDay,
  onBooking,
  onClosed,
  onFree,
}: {
  day: AgendaDay;
  isToday: boolean;
  copy: Copy;
  frozen: boolean;
  freshIds: Set<string>;
  onDay: () => void;
  onBooking: (slot: DaySlot) => void;
  onClosed: (from: string, to: string, ids: string[]) => void;
  onFree: (time: string) => void;
}) {
  const t = copy.app;
  const items = agendaItems(day.slots, isToday);
  const visible = items.filter((i) => i.kind !== "now");

  return (
    <section data-date={day.date} aria-label={copy.dayLong(day.date)} className="flex gap-2 py-3">
      {/* Calibrated on Google Calendar's agenda: 11 pt weekday, 20 pt date, a 36 pt circle for today. */}
      <button onClick={onDay} aria-label={copy.dayLong(day.date)} className="tap flex w-12 shrink-0 flex-col items-center self-start">
        <span className={cx("text-[11px] leading-4 font-medium tracking-[0.08em] uppercase", isToday ? "text-primary" : "text-muted")}>
          {copy.weekdaysShort[weekdayOf(day.date)]}
        </span>
        <span
          className={cx(
            "mt-0.5 grid h-9 w-9 place-items-center rounded-full text-[20px] leading-none tabular-nums",
            isToday ? "bg-primary font-medium text-on-primary" : day.closed ? "text-muted" : "text-ink",
          )}
        >
          {Number(day.date.slice(8, 10))}
        </span>
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {day.closed && (
          <button onClick={onDay} className="tap-row flex min-h-10 items-center gap-2 rounded-md px-3 text-left text-muted">
            <CalendarOff size={15} strokeWidth={1.75} className="shrink-0" aria-hidden />
            <span className="text-[14px]">{day.closed === "WEEKLY" ? t.weeklyOffShort : t.closureShort}</span>
          </button>
        )}
        {items.map((item) => {
          if (item.kind === "now") {
            return (
              <div key={item.key} data-now aria-hidden className="relative my-1 ml-1.5 h-[2px] rounded-full bg-now">
                <span className="absolute top-1/2 -left-1.5 h-3 w-3 -translate-y-1/2 rounded-full bg-now" />
              </div>
            );
          }
          if (item.kind === "booking") {
            const a = item.slot.appointment!;
            const fromWhatsApp = a.source === "WHATSAPP";
            return (
              <button
                key={item.key}
                onClick={() => onBooking(item.slot)}
                aria-label={`${item.from}, ${a.customerName}${fromWhatsApp ? `, ${t.whatsapp}` : ""}`}
                className={cx(
                  "tap flex min-h-[52px] w-full items-center gap-2.5 rounded-md bg-event py-[7px] pr-2.5 pl-3 text-left text-on-event [--tap-scale:0.98]",
                  item.slot.isPast && "opacity-50",
                  freshIds.has(a.id) && "animate-card-in",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-[19px] font-medium">{a.customerName}</span>
                  <span className="block text-[14px] leading-[18px] tabular-nums">
                    {item.from}-{item.to}
                  </span>
                </span>
                {fromWhatsApp && (
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-on-event/15" aria-hidden>
                    <MessageCircle size={15} strokeWidth={2} />
                  </span>
                )}
              </button>
            );
          }
          if (item.kind === "closed") {
            return (
              <button
                key={item.key}
                onClick={() => onClosed(item.from, item.to, item.ids)}
                disabled={item.isPast}
                className={cx("tap flex min-h-10 w-full items-center gap-2 rounded-md bg-fill px-3 text-left text-muted [--tap-scale:0.98]", item.isPast && "opacity-50")}
              >
                <Lock size={14} strokeWidth={2} className="shrink-0" aria-hidden />
                <span className="text-[14px] font-medium">{t.blocked}</span>
                <span className="text-[14px] tabular-nums">
                  {item.from}-{item.to}
                </span>
              </button>
            );
          }
          return (
            <button
              key={item.key}
              onClick={() => onFree(item.from)}
              disabled={frozen}
              className="tap-row flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-left text-muted disabled:opacity-60"
            >
              <Plus size={15} strokeWidth={2} className="shrink-0" aria-hidden />
              <span className="text-[14px]">
                {t.free} <span className="tabular-nums">{item.from}-{item.to}</span>
              </span>
            </button>
          );
        })}
        {!day.closed && visible.length === 0 && <p className="flex min-h-10 items-center px-3 text-[14px] text-muted">{t.noFreeTimes}</p>}
      </div>
    </section>
  );
}
