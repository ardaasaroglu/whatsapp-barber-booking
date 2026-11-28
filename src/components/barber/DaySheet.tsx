"use client";

import type { Copy } from "@/core/copy";
import type { AgendaDay } from "@/core/service";
import type { Settings } from "@/core/types";
import { PrimaryButton, Sheet } from "./Sheet";
import { cx } from "./shared";

export function DaySheet({
  copy,
  day,
  settings,
  busy,
  onClose,
  onToggle,
  onAdd,
}: {
  copy: Copy;
  day: AgendaDay;
  settings: Settings;
  busy: boolean;
  onClose: () => void;
  onToggle: () => void;
  onAdd: () => void;
}) {
  const t = copy.app;
  const status = day.closed === "WEEKLY" ? t.closedWeekly : day.closed === "CLOSURE" ? t.closedClosure : t.openHours(settings.openTime, settings.closeTime);
  return (
    <Sheet title={copy.dayLong(day.date)} dismissLabel={t.dismiss} onClose={onClose}>
      <p className="text-[15px] leading-snug text-muted">{status}</p>
      {!day.closed && (
        <PrimaryButton type="button" disabled={busy} onClick={onAdd}>
          {t.newEntry}
        </PrimaryButton>
      )}
      {day.closed !== "WEEKLY" && (
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          className={cx(
            "tap h-14 w-full rounded-full text-[16px] font-semibold [--tap-scale:0.98] disabled:opacity-40",
            day.closed ? "mt-6 bg-primary text-on-primary" : "mt-3 bg-fill text-primary",
          )}
        >
          {day.closed === "CLOSURE" ? t.openShop : t.closeShop}
        </button>
      )}
    </Sheet>
  );
}
