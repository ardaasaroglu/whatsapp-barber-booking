"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type { Copy } from "@/core/copy";
import { minutesOf, SLOT_MINUTES, timeOfMinutes } from "@/core/time";
import type { Settings } from "@/core/types";
import { PrimaryButton, SectionLabel, Sheet } from "./Sheet";
import { cx } from "./shared";

function TimeSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-[14px] font-medium text-muted">
        {label}
      </label>
      <div className="relative mt-2">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-14 w-full appearance-none rounded-xl bg-fill pr-10 pl-4 text-[17px] text-ink tabular-nums"
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <ChevronDown size={20} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" aria-hidden />
      </div>
    </div>
  );
}

const ALL_TIMES = Array.from({ length: 48 }, (_, i) => timeOfMinutes(i * SLOT_MINUTES));
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function SettingsSheet({
  copy,
  shopName,
  settings,
  busy,
  onSubmit,
  onClose,
}: {
  copy: Copy;
  shopName: string;
  settings: Settings;
  busy: boolean;
  onSubmit: (s: Settings) => void;
  onClose: () => void;
}) {
  const t = copy.app;
  const [open, setOpen] = useState(settings.openTime);
  const [close, setClose] = useState(settings.closeTime);
  const [off, setOff] = useState<number[]>(settings.closedWeekdays);
  const closeOptions = ALL_TIMES.filter((x) => minutesOf(x) > minutesOf(open));

  return (
    <Sheet title={t.settingsTitle} dismissLabel={t.dismiss} onClose={onClose}>
      <p className="-mt-1 mb-5 text-[15px] text-muted">{shopName}</p>
      <div className="grid grid-cols-2 gap-3">
        <TimeSelect
          label={t.openTime}
          value={open}
          options={ALL_TIMES.slice(0, -1)}
          onChange={(value) => {
            setOpen(value);
            if (minutesOf(close) <= minutesOf(value)) setClose(timeOfMinutes(minutesOf(value) + SLOT_MINUTES));
          }}
        />
        <TimeSelect label={t.closeTime} value={close} options={closeOptions} onChange={setClose} />
      </div>
      <p className="mt-3 text-[14px] leading-snug text-muted">{t.settingsHint}</p>
      <SectionLabel>{t.weeklyOff}</SectionLabel>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {WEEK_ORDER.map((day) => {
          const isOff = off.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={isOff}
              onClick={() => setOff(isOff ? off.filter((d) => d !== day) : [...off, day])}
              className={cx("tap h-12 rounded-xl text-[15px] font-medium", isOff ? "bg-primary text-on-primary" : "bg-fill text-ink")}
            >
              {copy.weekdaysShort[day]}
            </button>
          );
        })}
      </div>
      <PrimaryButton type="button" disabled={busy} onClick={() => onSubmit({ openTime: open, closeTime: close, closedWeekdays: off })}>
        {t.save}
      </PrimaryButton>
    </Sheet>
  );
}
