"use client";

import { useId, useState, type FormEvent } from "react";
import type { Copy } from "@/core/copy";
import type { AgendaView } from "@/core/service";
import { minutesOf } from "@/core/time";
import type { ActionResult } from "@/lib/api-client";
import { PrimaryButton, SectionLabel, Sheet } from "./Sheet";
import { cx, endOf, type Failed, type Mode } from "./shared";

export interface AddInput {
  mode: Mode;
  date: string;
  start: string;
  end: string | null;
  name: string;
}

export function AddSheet({
  copy,
  view,
  initial,
  busy,
  onClose,
  onSubmit,
  failureText,
}: {
  copy: Copy;
  view: AgendaView;
  initial: { date: string; time?: string; mode: Mode };
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: AddInput) => Promise<ActionResult | null>;
  failureText: (result: Failed) => string;
}) {
  const t = copy.app;
  const nameId = useId();
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [date, setDate] = useState(initial.date);
  const [start, setStart] = useState<string | null>(initial.time ?? null);
  const [end, setEnd] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const day = view.days.find((d) => d.date === date);
  const slots = day && !day.closed ? day.slots.filter((s) => !s.isPast && minutesOf(s.time) < minutesOf(view.settings.closeTime)) : [];

  const tap = (time: string) => {
    setError(null);
    if (mode === "book" || !start || end || minutesOf(time) <= minutesOf(start)) {
      setStart(time);
      setEnd(null);
      return;
    }
    setEnd(time);
  };
  const inRange = (time: string) => start !== null && end !== null && minutesOf(time) > minutesOf(start) && minutesOf(time) < minutesOf(end);

  const label = mode === "book" ? t.save : !start ? t.selectTime : end ? t.closeRangeLabel(start, endOf(end)) : t.closeOne(start);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!start) return;
    const result = await onSubmit({ mode, date, start, end, name });
    if (result && !result.ok) setError(failureText(result));
  };

  return (
    <Sheet title={t.newEntry} dismissLabel={t.dismiss} onClose={onClose}>
      <form onSubmit={submit}>
        {/* iOS segmented control: one filled track, a raised thumb that slides to the choice. */}
        <div role="group" aria-label={t.newEntry} className="relative grid grid-cols-2 rounded-full bg-fill p-1">
          <span
            aria-hidden
            className={cx(
              "absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.1),0_3px_8px_rgb(0_0_0/0.08)] transition-transform duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]",
              mode === "close" && "translate-x-full",
            )}
          />
          {(["book", "close"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setEnd(null);
                setError(null);
              }}
              className={cx("relative h-11 rounded-full text-[15px] transition-colors", mode === m ? "font-semibold text-ink" : "font-medium text-muted")}
            >
              {m === "book" ? t.modeBook : t.modeClose}
            </button>
          ))}
        </div>

        <SectionLabel>{t.dayLabel}</SectionLabel>
        <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1">
          {view.days.map((d) => {
            const selected = d.date === date;
            const label = copy.stripLabel(d.date, view.today);
            return (
              <button
                key={d.date}
                type="button"
                disabled={Boolean(d.closed)}
                aria-pressed={selected}
                onClick={() => {
                  setDate(d.date);
                  setStart(null);
                  setEnd(null);
                  setError(null);
                }}
                className={cx(
                  "tap flex h-16 w-[58px] shrink-0 flex-col items-center justify-center rounded-2xl text-center",
                  selected ? "bg-primary text-on-primary" : d.closed ? "text-muted opacity-45" : "bg-fill text-ink",
                )}
              >
                <span className="text-[12px] leading-none font-medium">{label.top}</span>
                <span className="mt-1.5 text-[19px] leading-none font-medium tabular-nums">{label.bottom}</span>
              </button>
            );
          })}
        </div>

        <SectionLabel>{t.timeLabel}</SectionLabel>
        {mode === "close" && <p className="mt-1 text-[14px] leading-snug text-muted">{t.rangeHelp}</p>}
        {slots.length === 0 ? (
          <p className="mt-3 text-[15px] text-muted">{t.noFreeTimes}</p>
        ) : (
          <div className="mt-2 grid grid-cols-4 gap-2">
            {slots.map((s) => {
              const selected = s.time === start || s.time === end;
              const taken = s.status !== "FREE";
              return (
                <button
                  key={s.time}
                  type="button"
                  disabled={taken}
                  aria-pressed={selected}
                  onClick={() => tap(s.time)}
                  className={cx(
                    "tap h-12 rounded-xl text-[16px] font-medium tabular-nums",
                    selected
                      ? "bg-primary text-on-primary"
                      : inRange(s.time)
                        ? "bg-fab text-on-fab"
                        : taken
                          ? "text-muted line-through opacity-50"
                          : "bg-fill text-ink",
                  )}
                >
                  {s.time}
                </button>
              );
            })}
          </div>
        )}

        {mode === "book" && (
          <>
            <SectionLabel>
              <label htmlFor={nameId}>
                {t.nameLabel} <span className="font-normal tracking-normal normal-case">({t.optional})</span>
              </label>
            </SectionLabel>
            <input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="done"
              placeholder={t.defaultName}
              className="mt-2 h-14 w-full rounded-xl bg-fill px-4 text-[17px] text-ink placeholder:text-muted"
            />
          </>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-[15px] leading-snug text-danger">
            {error}
          </p>
        )}
        <PrimaryButton disabled={busy || !start}>{label}</PrimaryButton>
      </form>
    </Sheet>
  );
}
