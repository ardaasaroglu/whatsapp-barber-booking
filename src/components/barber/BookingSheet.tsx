"use client";

import { ChevronRight, MessageCircle, Phone } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { Copy } from "@/core/copy";
import type { DaySlot } from "@/core/slots";
import { whatsAppLink } from "@/lib/api-client";
import { Sheet } from "./Sheet";
import { cx, endOf } from "./shared";

export function BookingSheet({
  copy,
  date,
  slot,
  demo,
  busy,
  onClose,
  onCancel,
  onDemoNotice,
}: {
  copy: Copy;
  date: string;
  slot: DaySlot;
  demo?: boolean;
  busy: boolean;
  onClose: () => void;
  onCancel: () => void;
  onDemoNotice: () => void;
}) {
  const t = copy.app;
  const a = slot.appointment!;
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const rows: Array<{ key: string; icon: ReactNode; label: string; href?: string }> = a.customerPhone
    ? [
        { key: "call", icon: <Phone size={19} strokeWidth={1.75} aria-hidden />, label: t.call, href: `tel:+${a.customerPhone}` },
        { key: "wa", icon: <MessageCircle size={19} strokeWidth={1.75} aria-hidden />, label: t.writeWhatsApp, href: whatsAppLink(a.customerPhone) },
      ]
    : [];

  return (
    <Sheet title={a.customerName} dismissLabel={t.dismiss} onClose={onClose}>
      <p className="text-[15px] leading-snug text-muted tabular-nums">
        {copy.dayLong(date)} · {slot.time}-{endOf(slot.time)} · {a.source === "WHATSAPP" ? t.whatsapp : t.manual}
      </p>

      {/* One inset grouped list: a filled card, rows split by a hairline that starts at the text. */}
      {rows.length > 0 && (
        <div className="mt-5 overflow-hidden rounded-2xl bg-fill">
          {rows.map((row, i) => {
            const inner = (
              <>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-raised">{row.icon}</span>
                <span className="flex-1 text-[16px]">{row.label}</span>
                <ChevronRight size={18} className="text-muted" aria-hidden />
              </>
            );
            const className = "tap-row flex h-14 w-full items-center gap-3 px-4 text-left";
            return (
              <Fragment key={row.key}>
                {i > 0 && <div aria-hidden className="ml-16 border-t-[0.5px] border-line" />}
                {demo ? (
                  <button type="button" onClick={onDemoNotice} className={className}>
                    {inner}
                  </button>
                ) : (
                  <a href={row.href} target={row.key === "wa" ? "_blank" : undefined} rel="noopener noreferrer" className={className}>
                    {inner}
                  </a>
                )}
              </Fragment>
            );
          })}
        </div>
      )}

      {!slot.isPast && (
        <button
          type="button"
          disabled={busy}
          onClick={() => (confirming ? onCancel() : setConfirming(true))}
          className={cx(
            "tap mt-6 h-14 w-full rounded-full text-[16px] font-semibold [--tap-scale:0.98] disabled:opacity-40",
            confirming ? "bg-danger text-on-danger" : "bg-fill text-danger",
          )}
        >
          {confirming ? t.confirmCancelBooking : t.cancelBooking}
        </button>
      )}
    </Sheet>
  );
}
