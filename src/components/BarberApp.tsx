"use client";

import { CalendarOff, ChevronDown, Lock, Phone, Plus, Settings as SettingsIcon, Store, TimerOff, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { COPY, type Copy } from "@/core/copy";
import type { ScheduleView, StripDay } from "@/core/service";
import { slotTimes, type DaySlot } from "@/core/slots";
import { istanbulDate, istanbulTime, minutesOf, SLOT_MINUTES, timeOfMinutes } from "@/core/time";
import type { Appointment, Locale, Settings } from "@/core/types";
import { AuthRequiredError, whatsAppLink, type ActionResult, type ScheduleApi } from "@/lib/api-client";

/**
 * The barber's single screen, built for one thumb between haircuts: date strip on top,
 * the day's 30-minute slots in the middle, the three day-level actions in the thumb zone at the
 * bottom. Every control is at least 56px tall. Destructive taps need a second tap.
 */

type SheetState = null | { kind: "add"; slot: DaySlot } | { kind: "range" } | { kind: "settings" };
type Failed = Extract<ActionResult, { ok: false }>;
type Succeeded = Extract<ActionResult, { ok: true }>;

interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface Toast {
  id: number;
  text: string;
  tone: "info" | "error";
  action?: ToastAction;
}

export interface BarberAppProps {
  api: ScheduleApi;
  locale: Locale;
  shopName: string;
  /** Demo mode: no phone calls, and "notify customer" goes to the simulated chat. */
  demo?: boolean;
  onAuthRequired?: () => void;
  onNotifyCustomer?: (appointment: Appointment, message: string) => void;
  canNotify?: (appointment: Appointment) => boolean;
  /** Keep the last loaded days on the phone so the schedule still opens without internet. */
  offlineCacheKey?: string;
}

const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");
const POLL_MS = 60_000;
const CACHED_DAYS = 14;

type CachedDay = { view: ScheduleView; savedAt: string };

/** Last known schedule per date, in this phone's storage. Never required: storage may be blocked. */
function readCachedDay(key: string, date: string | null): CachedDay | null {
  try {
    const store = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, CachedDay>;
    return store[date ?? istanbulDate(new Date())] ?? null;
  } catch {
    return null;
  }
}

function writeCachedDay(key: string, view: ScheduleView) {
  try {
    const store = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, CachedDay>;
    store[view.date] = { view, savedAt: new Date().toISOString() };
    const newest = Object.entries(store)
      .sort((a, b) => b[1].savedAt.localeCompare(a[1].savedAt))
      .slice(0, CACHED_DAYS);
    window.localStorage.setItem(key, JSON.stringify(Object.fromEntries(newest)));
  } catch {
    // Storage full or blocked: the app keeps working online.
  }
}

export function BarberApp({ api, locale, shopName, demo, onAuthRequired, onNotifyCustomer, canNotify, offlineCacheKey }: BarberAppProps) {
  const copy = COPY[locale];
  const t = copy.app;
  const [view, setView] = useState<ScheduleView | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [pendingCancel, setPendingCancel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dateRef = useRef<string | null>(null);
  const requestRef = useRef(0);
  const listRef = useRef<HTMLElement>(null);
  const scrolledFor = useRef<string | null>(null);

  const load = useCallback(
    async (target: string | null) => {
      const id = ++requestRef.current;
      try {
        const next = await api.getSchedule(target);
        if (id !== requestRef.current) return;
        setView(next);
        setOffline(false);
        setSavedAt(null);
        if (offlineCacheKey) writeCachedDay(offlineCacheKey, next);
      } catch (error) {
        if (error instanceof AuthRequiredError) {
          onAuthRequired?.();
          return;
        }
        if (id !== requestRef.current) return;
        setOffline(true);
        const cached = offlineCacheKey ? readCachedDay(offlineCacheKey, target) : null;
        if (cached) {
          setView(cached.view);
          setSavedAt(cached.savedAt);
        }
      }
    },
    [api, onAuthRequired, offlineCacheKey],
  );

  useEffect(() => {
    dateRef.current = date;
    const timer = window.setTimeout(() => void load(date), 0);
    return () => window.clearTimeout(timer);
  }, [date, load]);

  // Fresh data whenever the app comes back to the front, plus a slow poll while it is open.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(dateRef.current);
    };
    const timer = window.setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    const unsubscribe = api.subscribe?.(() => void load(dateRef.current));
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      unsubscribe?.();
    };
  }, [api, load]);

  // Opening a day lands on "now" (today) or the top (other days). Polling never moves the list.
  useEffect(() => {
    const list = listRef.current;
    if (!view || !list || scrolledFor.current === view.date) return;
    scrolledFor.current = view.date;
    const target = list.querySelector<HTMLElement>("[data-focus]");
    list.scrollTop = target ? Math.max(0, target.offsetTop - 12) : 0;
  }, [view]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.action ? 7000 : 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!pendingCancel) return;
    const timer = window.setTimeout(() => setPendingCancel(null), 4000);
    return () => window.clearTimeout(timer);
  }, [pendingCancel]);

  const showToast = useCallback((text: string, tone: Toast["tone"] = "info", action?: ToastAction) => {
    setToast({ id: Date.now(), text, tone, action });
  }, []);

  const failureText = useCallback(
    (result: Failed) => result.message || t.errors[(result.code ?? "NETWORK") as keyof typeof t.errors] || t.errors.NETWORK,
    [t],
  );

  /** Runs an action, reports it, reloads the day. Returns the result so sheets can show errors inline. */
  const run = useCallback(
    async (task: () => Promise<ActionResult>, options: { inlineError?: boolean; onSuccess?: (r: Succeeded) => void } = {}) => {
      setBusy(true);
      try {
        const result = await task();
        if (result.ok) {
          if (options.onSuccess) options.onSuccess(result);
          else if (result.message) showToast(result.message);
        } else if (!options.inlineError) {
          showToast(failureText(result), "error");
        }
        await load(dateRef.current);
        return result;
      } catch (error) {
        if (error instanceof AuthRequiredError) onAuthRequired?.();
        return null;
      } finally {
        setBusy(false);
      }
    },
    [failureText, load, onAuthRequired, showToast],
  );

  if (!view) {
    return (
      <div className="flex h-full items-center justify-center bg-paper px-6 text-center text-[15px] font-medium text-muted" role="status">
        {offline ? t.offline : t.loading}
      </div>
    );
  }

  const { today, settings, closed, slots, strip } = view;
  const selected = view.date;
  const booked = slots.filter((s) => s.status === "BOOKED").length;
  const free = slots.filter((s) => s.status === "FREE" && !s.isPast).length;
  const focusTime = selected === today ? slots.find((s) => !s.isPast)?.time : undefined;
  // Offline, the schedule is read-only: a tap that cannot reach the server would only confuse.
  const frozen = busy || offline;

  const cancelBooking = (slot: DaySlot) => {
    const appointment = slot.appointment;
    if (!appointment) return;
    if (pendingCancel !== appointment.id) {
      setPendingCancel(appointment.id);
      return;
    }
    setPendingCancel(null);
    void run(() => api.cancel(appointment.id), {
      onSuccess: (result) => {
        const message = t.notifyText(appointment.customerName.split(" ")[0] ?? "", copy.dateTime(selected, slot.time));
        const action = notifyAction(appointment, message);
        showToast(result.message ?? t.cancelled, "info", action);
      },
    });
  };

  const notifyAction = (appointment: Appointment, message: string): ToastAction | undefined => {
    if (appointment.source !== "WHATSAPP") return undefined;
    if (onNotifyCustomer) {
      if (canNotify && !canNotify(appointment)) return undefined;
      return { label: t.notifyCustomer, onClick: () => onNotifyCustomer(appointment, message) };
    }
    return appointment.customerPhone ? { label: t.notifyCustomer, href: whatsAppLink(appointment.customerPhone, message) } : undefined;
  };

  const toggleClosure = () => void run(() => api.toggleClosure(selected));

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-paper text-ink">
      <header className="shrink-0 border-b border-line bg-paper pt-[env(safe-area-inset-top)]">
        <div className="px-4 pt-4 pb-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-[13px] font-semibold text-muted">{shopName}</p>
            <p className="shrink-0 text-[13px] font-semibold text-muted tabular-nums">{t.summary(booked, free)}</p>
          </div>
          <h1 className="mt-0.5 truncate text-[22px] leading-7 font-semibold tracking-[-0.01em]">{copy.relativeDay(selected, today)}</h1>
        </div>
        <DateStrip copy={copy} strip={strip} today={today} selected={selected} onSelect={(d) => setDate(d)} />
      </header>

      {offline && (
        <p role="status" className="shrink-0 bg-ink px-4 py-2 text-center text-[14px] font-medium text-white">
          {savedAt ? t.offlineSaved(istanbulTime(new Date(savedAt))) : t.offline}
        </p>
      )}

      <main ref={listRef} className="relative flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-6">
        {closed && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl border border-ink bg-card px-4 py-3">
            <CalendarOff size={22} className="shrink-0" aria-hidden />
            <p className="flex-1 text-[15px] leading-snug font-medium">{closed === "CLOSURE" ? t.closedClosure : t.closedWeekly}</p>
            {closed === "CLOSURE" && (
              <button onClick={toggleClosure} disabled={frozen} className="press h-12 shrink-0 rounded-xl bg-ink px-4 text-[15px] font-semibold text-white disabled:opacity-40">
                {t.openShop}
              </button>
            )}
          </div>
        )}
        <ol className="flex flex-col gap-2">
          {slots.map((slot) => (
            <SlotRow
              key={slot.time}
              slot={slot}
              focus={slot.time === focusTime}
              copy={copy}
              demo={demo}
              busy={frozen}
              pendingCancel={pendingCancel === slot.appointment?.id}
              onAdd={() => setSheet({ kind: "add", slot })}
              onBlock={() => void run(() => api.blockSlot(selected, slot.time))}
              onUnblock={() => slot.appointment && void run(() => api.cancel(slot.appointment!.id))}
              onCancel={() => cancelBooking(slot)}
              onDemoCall={() => showToast(t.callDisabledInDemo)}
            />
          ))}
        </ol>
      </main>

      <nav className="grid shrink-0 grid-cols-3 gap-2 border-t border-line bg-card px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <BarButton icon={<TimerOff size={22} aria-hidden />} label={t.blockRange} disabled={Boolean(closed) || frozen} onClick={() => setSheet({ kind: "range" })} />
        <BarButton
          icon={<Store size={22} aria-hidden />}
          label={closed === "CLOSURE" ? t.openShop : t.closeShop}
          active={closed === "CLOSURE"}
          disabled={closed === "WEEKLY" || frozen}
          onClick={toggleClosure}
        />
        <BarButton icon={<SettingsIcon size={22} aria-hidden />} label={t.settings} disabled={offline} onClick={() => setSheet({ kind: "settings" })} />
      </nav>

      <ToastView toast={toast} />

      {sheet?.kind === "add" && (
        <AddSheet
          copy={copy}
          slot={sheet.slot}
          busy={busy}
          onClose={() => setSheet(null)}
          onSubmit={(name) => void run(() => api.addBooking(selected, sheet.slot.time, name), { onSuccess: (r) => { setSheet(null); if (r.message) showToast(r.message); } })}
        />
      )}
      {sheet?.kind === "range" && (
        <RangeSheet
          copy={copy}
          settings={settings}
          date={selected}
          now={view.now}
          busy={busy}
          onClose={() => setSheet(null)}
          onSubmit={(from, to) =>
            run(() => api.blockRange(selected, from, to), { inlineError: true, onSuccess: (r) => { setSheet(null); if (r.message) showToast(r.message); } })
          }
          failureText={failureText}
        />
      )}
      {sheet?.kind === "settings" && (
        <SettingsSheet
          copy={copy}
          settings={settings}
          busy={busy}
          onClose={() => setSheet(null)}
          onSubmit={(next) => void run(() => api.saveSettings(next), { onSuccess: (r) => { setSheet(null); if (r.message) showToast(r.message); } })}
        />
      )}
    </div>
  );
}

function DateStrip({ copy, strip, today, selected, onSelect }: { copy: Copy; strip: StripDay[]; today: string; selected: string; onSelect: (date: string) => void }) {
  const selectedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [selected]);

  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-2.5 pb-3" role="tablist" aria-label={copy.app.dateStrip}>
      {strip.map((day) => {
        const isSelected = day.date === selected;
        const label = copy.stripLabel(day.date, today);
        const description = [copy.dayLong(day.date), day.closed ? copy.app.closedDay : null, day.bookings ? copy.app.bookingsCount(day.bookings) : null]
          .filter(Boolean)
          .join(", ");
        return (
          <button
            key={day.date}
            ref={isSelected ? selectedRef : undefined}
            role="tab"
            aria-selected={isSelected}
            aria-label={description}
            onClick={() => onSelect(day.date)}
            className={cx(
              "press relative flex h-16 w-[58px] shrink-0 flex-col items-center justify-center rounded-2xl text-center",
              isSelected ? "bg-ink text-white" : day.closed ? "hatch border border-line text-muted" : "border border-line bg-card",
              !isSelected && day.date === today && "border-2 border-ink",
            )}
          >
            <span className="text-[12px] leading-none font-semibold">{label.top}</span>
            <span className="mt-1.5 text-[20px] leading-none font-semibold tabular-nums">{label.bottom}</span>
            {day.bookings > 0 && (
              <span
                aria-hidden
                className={cx(
                  "absolute -top-2 -right-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 text-[12px] font-bold tabular-nums ring-2 ring-paper",
                  isSelected ? "bg-accent text-white" : "bg-ink text-white",
                )}
              >
                {day.bookings}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SlotTime({ slot, light, nowLabel }: { slot: DaySlot; light?: boolean; nowLabel: string }) {
  return (
    <div className="w-[56px] shrink-0">
      <p className="text-[19px] leading-none font-semibold tabular-nums">{slot.time}</p>
      {slot.isNow && <p className={cx("mt-1.5 text-[12px] font-bold tracking-wide uppercase", light ? "text-[#ff9d8a]" : "text-accent")}>{nowLabel}</p>}
    </div>
  );
}

interface SlotRowProps {
  slot: DaySlot;
  focus: boolean;
  copy: Copy;
  demo?: boolean;
  busy: boolean;
  pendingCancel: boolean;
  onAdd: () => void;
  onBlock: () => void;
  onUnblock: () => void;
  onCancel: () => void;
  onDemoCall: () => void;
}

function SlotRow({ slot, focus, copy, demo, busy, pendingCancel, onAdd, onBlock, onUnblock, onCancel, onDemoCall }: SlotRowProps) {
  const t = copy.app;
  const base = "flex min-h-[72px] items-center gap-3 rounded-2xl px-3 py-2";
  const focusProps = focus ? { "data-focus": "" } : {};

  if (slot.status === "FREE") {
    return (
      <li {...focusProps} className={cx(base, "border bg-card", slot.isNow ? "border-accent" : "border-line", slot.isPast && "opacity-50")}>
        <SlotTime slot={slot} nowLabel={t.now} />
        <span className="flex-1 text-[15px] text-muted">{t.free}</span>
        {!slot.isPast && (
          <div className="flex gap-2">
            <button onClick={onAdd} disabled={busy} className="press inline-flex h-14 items-center gap-1.5 rounded-xl bg-ink px-4 text-[16px] font-semibold text-white">
              <Plus size={20} aria-hidden />
              {t.add}
            </button>
            <button onClick={onBlock} disabled={busy} className="press inline-flex h-14 items-center rounded-xl border border-line bg-card px-4 text-[16px] font-semibold">
              {t.block}
            </button>
          </div>
        )}
      </li>
    );
  }

  const appointment = slot.appointment!;

  if (slot.status === "BLOCKED") {
    return (
      <li {...focusProps} className={cx(base, "hatch border border-line", slot.isPast && "opacity-50")}>
        <SlotTime slot={slot} nowLabel={t.now} />
        <span className="flex flex-1 items-center gap-1.5 text-[15px] font-semibold text-muted">
          <Lock size={16} aria-hidden />
          {t.blocked}
        </span>
        {!slot.isPast && (
          <button onClick={onUnblock} disabled={busy} className="press h-14 rounded-xl border border-line bg-card px-5 text-[16px] font-semibold">
            {t.unblock}
          </button>
        )}
      </li>
    );
  }

  const fromWhatsApp = appointment.source === "WHATSAPP";
  const callClass = "press grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-white/12";
  return (
    <li {...focusProps} className={cx(base, "bg-ink text-white", slot.isNow && "ring-2 ring-accent ring-offset-2 ring-offset-paper", slot.isPast && "opacity-60")}>
      <SlotTime slot={slot} light nowLabel={t.now} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[17px] leading-tight font-semibold">{appointment.customerName}</p>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] font-medium text-white/80">
          <span className={cx("h-2 w-2 rounded-full", fromWhatsApp ? "bg-[#3ccf74]" : "bg-white/55")} aria-hidden />
          {fromWhatsApp ? t.whatsapp : t.manual}
        </p>
      </div>
      {appointment.customerPhone &&
        (demo ? (
          <button onClick={onDemoCall} aria-label={`${t.call}: ${appointment.customerName}`} className={callClass}>
            <Phone size={22} aria-hidden />
          </button>
        ) : (
          <a href={`tel:+${appointment.customerPhone}`} aria-label={`${t.call}: ${appointment.customerName}`} className={callClass}>
            <Phone size={22} aria-hidden />
          </a>
        ))}
      {!slot.isPast && (
        <button
          onClick={onCancel}
          disabled={busy}
          className={cx("press h-14 shrink-0 rounded-xl px-3.5 text-[15px] font-semibold", pendingCancel ? "bg-danger text-white" : "bg-white/12")}
        >
          {pendingCancel ? t.confirmCancel : t.cancel}
        </button>
      )}
    </li>
  );
}

function BarButton({ icon, label, onClick, disabled, active }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={label}
      className={cx(
        "press flex h-[60px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[13px] leading-tight font-semibold",
        active ? "bg-ink text-white" : "text-ink",
        disabled && "opacity-40",
      )}
    >
      {icon}
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

function ToastView({ toast }: { toast: Toast | null }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-20 flex justify-center px-3" aria-live="polite">
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={cx(
            "pointer-events-auto flex w-full max-w-[440px] animate-toast-in items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-[0_12px_32px_-12px_rgb(0_0_0/0.55)]",
            toast.tone === "error" ? "bg-danger" : "bg-ink-soft",
          )}
        >
          <p className="flex-1 text-[15px] leading-snug font-medium">{toast.text}</p>
          {toast.action &&
            (toast.action.href ? (
              <a href={toast.action.href} target="_blank" rel="noopener noreferrer" className="press inline-flex h-11 shrink-0 items-center rounded-xl bg-white px-3 text-[14px] font-semibold text-ink">
                {toast.action.label}
              </a>
            ) : (
              <button onClick={toast.action.onClick} className="press inline-flex h-11 shrink-0 items-center rounded-xl bg-white px-3 text-[14px] font-semibold text-ink">
                {toast.action.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function Sheet({ title, dismissLabel, onClose, children }: { title: string; dismissLabel: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-end">
      <div className="absolute inset-0 animate-fade-in bg-ink/45" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative max-h-[92%] animate-sheet-in overflow-y-auto rounded-t-[28px] bg-card px-5 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-sheet"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-line" aria-hidden />
        <div className="mt-3 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-[20px] font-semibold tracking-[-0.01em]">
            {title}
          </h2>
          <button onClick={onClose} aria-label={dismissLabel} className="press -mr-2 grid h-12 w-12 place-items-center rounded-full">
            <X size={22} aria-hidden />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function PrimaryButton({ children, disabled, type = "submit", onClick }: { children: ReactNode; disabled?: boolean; type?: "submit" | "button"; onClick?: () => void }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} className="press mt-5 h-14 w-full rounded-xl bg-ink text-[17px] font-semibold text-white disabled:opacity-60">
      {children}
    </button>
  );
}

function AddSheet({ copy, slot, busy, onSubmit, onClose }: { copy: Copy; slot: DaySlot; busy: boolean; onSubmit: (name: string) => void; onClose: () => void }) {
  const t = copy.app;
  const [name, setName] = useState("");
  const inputId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(name);
  };
  return (
    <Sheet title={t.addTitle(slot.time)} dismissLabel={t.dismiss} onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor={inputId} className="block text-[15px] font-semibold">
          {t.nameLabel} <span className="font-normal text-muted">({t.optional})</span>
        </label>
        <input
          id={inputId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          placeholder={t.defaultName}
          className="mt-2 h-14 w-full rounded-xl border border-line bg-paper px-4 text-[17px] outline-none placeholder:text-[#8a8178] focus:border-ink"
        />
        <PrimaryButton disabled={busy}>{t.save}</PrimaryButton>
      </form>
    </Sheet>
  );
}

function TimeSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-[15px] font-semibold">
        {label}
      </label>
      <div className="relative mt-2">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-14 w-full appearance-none rounded-xl border border-line bg-paper pr-10 pl-4 text-[18px] font-semibold tabular-nums outline-none focus:border-ink"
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

function RangeSheet({
  copy,
  settings,
  date,
  now,
  busy,
  onSubmit,
  onClose,
  failureText,
}: {
  copy: Copy;
  settings: Settings;
  date: string;
  now: string;
  busy: boolean;
  onSubmit: (from: string, to: string) => Promise<ActionResult | null>;
  onClose: () => void;
  failureText: (result: Failed) => string;
}) {
  const t = copy.app;
  const starts = slotTimes(settings);
  const ends = [...starts.slice(1), settings.closeTime];
  const nowAt = new Date(now);
  const current = istanbulDate(nowAt) === date ? Math.floor(minutesOf(istanbulTime(nowAt)) / SLOT_MINUTES) * SLOT_MINUTES : -1;
  const initialFrom = starts.find((s) => minutesOf(s) >= current) ?? starts[0];
  const initialTo = ends.filter((e) => minutesOf(e) > minutesOf(initialFrom)).find((e) => minutesOf(e) >= minutesOf(initialFrom) + 120) ?? settings.closeTime;

  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [error, setError] = useState<string | null>(null);
  const endOptions = ends.filter((e) => minutesOf(e) > minutesOf(from));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await onSubmit(from, to);
    if (result && !result.ok) setError(failureText(result));
  };

  return (
    <Sheet title={t.rangeTitle} dismissLabel={t.dismiss} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <TimeSelect
            label={t.rangeFrom}
            value={from}
            options={starts}
            onChange={(value) => {
              setFrom(value);
              setError(null);
              if (minutesOf(to) <= minutesOf(value)) setTo(timeOfMinutes(minutesOf(value) + SLOT_MINUTES));
            }}
          />
          <TimeSelect
            label={t.rangeTo}
            value={to}
            options={endOptions}
            onChange={(value) => {
              setTo(value);
              setError(null);
            }}
          />
        </div>
        <p className="mt-3 text-[14px] text-muted">{t.rangeHint}</p>
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-[#fdecea] px-4 py-3 text-[15px] leading-snug font-medium text-danger">
            {error}
          </p>
        )}
        <PrimaryButton disabled={busy}>{t.rangeSubmit}</PrimaryButton>
      </form>
    </Sheet>
  );
}

const ALL_TIMES = Array.from({ length: 48 }, (_, i) => timeOfMinutes(i * SLOT_MINUTES));
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function SettingsSheet({ copy, settings, busy, onSubmit, onClose }: { copy: Copy; settings: Settings; busy: boolean; onSubmit: (s: Settings) => void; onClose: () => void }) {
  const t = copy.app;
  const [open, setOpen] = useState(settings.openTime);
  const [close, setClose] = useState(settings.closeTime);
  const [off, setOff] = useState<number[]>(settings.closedWeekdays);
  const closeOptions = ALL_TIMES.filter((x) => minutesOf(x) > minutesOf(open));

  return (
    <Sheet title={t.settingsTitle} dismissLabel={t.dismiss} onClose={onClose}>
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
      <p className="mt-3 text-[14px] text-muted">{t.settingsHint}</p>
      <fieldset className="mt-5">
        <legend className="text-[15px] font-semibold">{t.weeklyOff}</legend>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {WEEK_ORDER.map((day) => {
            const isOff = off.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={isOff}
                onClick={() => setOff(isOff ? off.filter((d) => d !== day) : [...off, day])}
                className={cx("press h-12 rounded-xl border text-[15px] font-semibold", isOff ? "border-ink bg-ink text-white" : "border-line bg-card")}
              >
                {copy.weekdaysShort[day]}
              </button>
            );
          })}
        </div>
      </fieldset>
      <PrimaryButton type="button" disabled={busy} onClick={() => onSubmit({ openTime: open, closeTime: close, closedWeekdays: off })}>
        {t.save}
      </PrimaryButton>
    </Sheet>
  );
}
