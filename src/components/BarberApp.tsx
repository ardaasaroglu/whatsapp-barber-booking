"use client";

import { ArrowLeft, CalendarOff, ChevronDown, ChevronRight, Lock, MessageCircle, Phone, Plus, Search, Settings as SettingsIcon, X } from "lucide-react";
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { agendaItems } from "@/core/agenda";
import { COPY, type Copy } from "@/core/copy";
import { searchBookings, type SearchHit } from "@/core/search";
import type { AgendaDay, AgendaView } from "@/core/service";
import type { DaySlot } from "@/core/slots";
import { addDays, istanbulDate, istanbulTime, minutesOf, SLOT_MINUTES, timeOfMinutes, weekdayOf } from "@/core/time";
import type { Appointment, Locale, Settings } from "@/core/types";
import { AuthRequiredError, whatsAppLink, type ActionResult, type ScheduleApi } from "@/lib/api-client";

/**
 * The barber's single screen, modeled on a phone calendar's agenda: one scrolling list of days,
 * bookings as cards, closed time as a gray block, free time as a quiet line, a "now" line, and one +
 * button in the thumb zone. Every action lives in a bottom sheet, so the list stays calm.
 * The chrome follows Apple's rules: a translucent bar the list scrolls under (no hard divider),
 * filled controls instead of outlines, feedback on touch-down, and sheets you can drag away
 * that leave the way they came in.
 */

type Mode = "book" | "close";

type SheetState =
  | null
  | { kind: "add"; date: string; time?: string; mode: Mode }
  | { kind: "booking"; date: string; slot: DaySlot }
  | { kind: "closed"; date: string; from: string; to: string; ids: string[] }
  | { kind: "day"; day: AgendaDay }
  | { kind: "settings" };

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
  /** Keep the last loaded agenda on the phone so it still opens without internet. */
  offlineCacheKey?: string;
}

const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");
const POLL_MS = 60_000;
const endOf = (time: string) => timeOfMinutes(minutesOf(time) + SLOT_MINUTES);

const TOAST_EXIT_MS = 180;
const SHEET_EXIT_MS = 260;
const SHEET_SETTLE_MS = 320;
const EASE_DRAWER = "cubic-bezier(0.32, 0.72, 0, 1)";

/** True while the open sheet slides away, so every sheet leaves along the path it came in on. */
const SheetLeaving = createContext(false);

type Cached = { view: AgendaView; savedAt: string };

/** Last known agenda in this phone's storage. Never required: storage may be blocked. */
function readCache(key: string): Cached | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, view: AgendaView) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ view, savedAt: new Date().toISOString() } satisfies Cached));
  } catch {
    // Storage full or blocked: the app keeps working online.
  }
}

export function BarberApp({ api, locale, shopName, demo, onAuthRequired, onNotifyCustomer, canNotify, offlineCacheKey }: BarberAppProps) {
  const copy = COPY[locale];
  const t = copy.app;
  const [view, setView] = useState<AgendaView | null>(null);
  const [offline, setOffline] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const [topDate, setTopDate] = useState<string | null>(null);
  const [scrolledDown, setScrolledDown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [sheetSeq, setSheetSeq] = useState(0);
  const [toastLeaving, setToastLeaving] = useState(false);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [titleMoved, setTitleMoved] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const requestRef = useRef(0);
  const loadedAt = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const leaveTimer = useRef<number | undefined>(undefined);
  const knownIds = useRef<Set<string> | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const scrolled = useRef(false);

  const load = useCallback(async () => {
    const id = ++requestRef.current;
    try {
      const next = await api.getAgenda();
      if (id !== requestRef.current) return;
      setView(next);
      // A booking that was not there on the last load (the bot's, or one just added) arrives with a short
      // fade, so the eye finds it. Never on the first load: the app opens dozens of times a day.
      const ids = new Set(next.days.flatMap((d) => d.slots.flatMap((s) => (s.status === "BOOKED" && s.appointment ? [s.appointment.id] : []))));
      const known = knownIds.current;
      setFreshIds(known ? new Set([...ids].filter((x) => !known.has(x))) : new Set());
      knownIds.current = ids;
      setOffline(false);
      setSavedAt(null);
      loadedAt.current = new Date().toISOString();
      if (offlineCacheKey) writeCache(offlineCacheKey, next);
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        onAuthRequired?.();
        return;
      }
      if (id !== requestRef.current) return;
      setOffline(true);
      const cached = offlineCacheKey ? readCache(offlineCacheKey) : null;
      if (cached) setView((current) => current ?? cached.view);
      setSavedAt(loadedAt.current ?? cached?.savedAt ?? null);
    }
  }, [api, onAuthRequired, offlineCacheKey]);

  // First load, a slow poll while open, a refresh whenever the app comes back to the front.
  useEffect(() => {
    const first = window.setTimeout(() => {
      // Open on the copy saved earlier today and refresh behind it: no wait while the database wakes up.
      const cached = offlineCacheKey ? readCache(offlineCacheKey) : null;
      if (cached && cached.view.today === istanbulDate(new Date())) setView((current) => current ?? cached.view);
      void load();
    }, 0);
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    const unsubscribe = api.subscribe?.(() => void load());
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      unsubscribe?.();
    };
  }, [api, load, offlineCacheKey]);

  const scrollToNow = useCallback((smooth: boolean) => {
    const list = listRef.current;
    const marker = list?.querySelector<HTMLElement>("[data-now]");
    if (!list) return;
    // Land "now" a little below the bar, so the day it belongs to stays in view.
    const bar = headerRef.current?.offsetHeight ?? 0;
    list.scrollTo({ top: marker ? Math.max(0, marker.offsetTop - bar - 96) : 0, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // Opening the app lands on "now". Polling never moves the list.
  useEffect(() => {
    if (!view || scrolled.current) return;
    scrolled.current = true;
    scrollToNow(false);
  }, [view, scrollToNow]);

  // A toast waits while the phone is locked or the app is in the background, so an action like
  // "Notify customer" is never missed. It leaves with a short fade instead of vanishing.
  useEffect(() => {
    if (!toast) return;
    let remaining = toast.action ? 7000 : 3200;
    let startedAt = Date.now();
    let timer: number | undefined;
    const leave = () => {
      setToastLeaving(true);
      timer = window.setTimeout(() => {
        setToast(null);
        setToastLeaving(false);
      }, TOAST_EXIT_MS);
    };
    const startTimer = () => {
      startedAt = Date.now();
      timer = window.setTimeout(leave, Math.max(0, remaining));
    };
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") remaining -= Date.now() - startedAt;
      else startTimer();
    };
    startTimer();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [toast]);

  const showToast = useCallback((text: string, tone: Toast["tone"] = "info", action?: ToastAction) => {
    setToastLeaving(false);
    setToast({ id: Date.now(), text, tone, action });
  }, []);

  const failureText = useCallback(
    (result: Failed) => result.message || t.errors[(result.code ?? "NETWORK") as keyof typeof t.errors] || t.errors.NETWORK,
    [t],
  );

  /** Runs an action, reports it, reloads. Returns the result so a sheet can show errors inline. */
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
        await load();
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
      <div className="barber-theme flex h-full items-center justify-center bg-paper px-6 text-center text-[15px] font-medium text-muted" role="status">
        {offline ? t.offline : t.loading}
      </div>
    );
  }

  // Offline, the agenda is read-only: a tap that cannot reach the server would only confuse.
  const frozen = busy || offline;
  const firstOpenDay = view.days.find((d) => !d.closed)?.date ?? view.today;
  // A sheet slides down before it unmounts; the next one always mounts fresh.
  const openSheet = (next: NonNullable<SheetState>) => {
    window.clearTimeout(leaveTimer.current);
    setLeaving(false);
    setSheet(next);
    setSheetSeq((n) => n + 1);
  };
  const closeSheet = () => {
    setLeaving(true);
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      setSheet(null);
      setLeaving(false);
    }, SHEET_EXIT_MS);
  };
  const done = (r: Succeeded) => {
    closeSheet();
    if (r.message) showToast(r.message);
  };

  const notifyAction = (appointment: Appointment, message: string): ToastAction | undefined => {
    if (appointment.source !== "WHATSAPP") return undefined;
    if (onNotifyCustomer) {
      if (canNotify && !canNotify(appointment)) return undefined;
      return { label: t.notifyCustomer, onClick: () => onNotifyCustomer(appointment, message) };
    }
    return appointment.customerPhone ? { label: t.notifyCustomer, href: whatsAppLink(appointment.customerPhone, message) } : undefined;
  };

  const cancelBooking = (date: string, slot: DaySlot) => {
    const appointment = slot.appointment;
    if (!appointment) return;
    void run(() => api.cancel(appointment.id), {
      onSuccess: (result) => {
        closeSheet();
        const message = t.notifyText(appointment.customerName.split(" ")[0] ?? "", copy.dateTime(date, slot.time));
        showToast(result.message ?? t.cancelled, "info", notifyAction(appointment, message));
      },
    });
  };

  const openRange = (ids: string[]) =>
    void run(
      async () => {
        for (const id of ids) {
          const result = await api.cancel(id);
          if (!result.ok) return result;
        }
        return { ok: true, message: t.rangeOpened };
      },
      { onSuccess: done },
    );

  // The title follows the scroll, like a calendar: "Kasım" until December reaches the top.
  const onListScroll = () => {
    const list = listRef.current;
    if (!list) return;
    setScrolledDown(list.scrollTop > 2);
    const edge = (headerRef.current?.offsetHeight ?? 0) + 8;
    let current = view.days[0]?.date ?? view.today;
    for (const section of list.querySelectorAll<HTMLElement>("[data-date]")) {
      if (section.offsetTop - list.scrollTop > edge) break;
      current = section.dataset.date ?? current;
    }
    setTopDate(current);
    if (copy.monthName(current) !== copy.monthName(view.today)) setTitleMoved(true);
  };

  // Focus inside the tap itself: iOS raises the keyboard only for a focus made during the gesture.
  const openSearch = () => {
    flushSync(() => setSearch(""));
    searchInputRef.current?.focus();
  };

  const month = copy.monthName(topDate ?? view.today);

  return (
    <div className="barber-theme relative flex h-full flex-col overflow-hidden bg-paper text-ink">
      <div ref={listRef} onScroll={onListScroll} className="relative flex-1 overflow-y-auto overscroll-contain">
        <header ref={headerRef} data-scrolled={scrolledDown} className="nav-material sticky top-0 z-10 pt-[env(safe-area-inset-top)]">
          <div className="flex h-13 items-center gap-1 pr-2 pl-5">
            {/* Keyed by month: a new month blurs in instead of swapping letters in place. */}
            <h1 key={month} className={cx("min-w-0 flex-1 truncate text-[22px] font-medium tracking-[-0.01em]", titleMoved && "animate-title-in")}>
              {month}
            </h1>
            <button onClick={openSearch} aria-label={t.searchLabel} className="tap grid h-12 w-12 place-items-center rounded-full">
              <Search size={22} strokeWidth={1.75} aria-hidden />
            </button>
            <button onClick={() => scrollToNow(true)} aria-label={t.goToToday} className="tap grid h-12 w-12 place-items-center rounded-full">
              <span className="grid h-[22px] w-[22px] place-items-center rounded-[6px] border-[1.75px] border-current text-[11px] leading-none font-semibold tabular-nums">
                {Number(view.today.slice(8, 10))}
              </span>
            </button>
            <button
              onClick={() => openSheet({ kind: "settings" })}
              disabled={offline}
              aria-label={t.settings}
              className="tap grid h-12 w-12 place-items-center rounded-full disabled:opacity-40"
            >
              <SettingsIcon size={22} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          {offline && (
            <p role="status" className="bg-ink-soft px-5 py-2 text-center text-[14px] font-medium text-white">
              {savedAt ? t.offlineSaved(istanbulTime(new Date(savedAt))) : t.offline}
            </p>
          )}
        </header>

        <div className="pt-1 pr-3 pb-32 pl-2">
          {view.days.map((day, index) => (
            <Fragment key={day.date}>
              {index > 0 && weekdayOf(day.date) === 1 && (
                <p className="pt-5 pb-1 pl-[56px] text-[12px] font-medium tracking-[0.06em] text-muted uppercase">
                  {t.weekRange(copy.dayMonth(day.date), copy.dayMonth(addDays(day.date, 6)))}
                </p>
              )}
              <DaySection
                day={day}
                isToday={index === 0}
                copy={copy}
                frozen={frozen}
                freshIds={freshIds}
                onDay={() => openSheet({ kind: "day", day })}
                onBooking={(slot) => openSheet({ kind: "booking", date: day.date, slot })}
                onClosed={(from, to, ids) => openSheet({ kind: "closed", date: day.date, from, to, ids })}
                onFree={(time) => openSheet({ kind: "add", date: day.date, time, mode: "book" })}
              />
            </Fragment>
          ))}
        </div>
      </div>

      <button
        onClick={() => openSheet({ kind: "add", date: firstOpenDay, mode: "book" })}
        disabled={frozen}
        aria-label={t.fabLabel}
        className="tap absolute right-4 bottom-[calc(16px+env(safe-area-inset-bottom))] z-10 grid h-14 w-14 place-items-center rounded-2xl bg-fab text-on-fab shadow-[0_4px_8px_3px_rgb(0_0_0/0.15),0_1px_3px_rgb(0_0_0/0.3)] disabled:opacity-40"
      >
        <Plus size={26} strokeWidth={2} aria-hidden />
      </button>

      {search !== null && (
        <SearchView
          copy={copy}
          days={view.days}
          query={search}
          inputRef={searchInputRef}
          onQuery={setSearch}
          onClose={() => setSearch(null)}
          onPick={(hit) => openSheet({ kind: "booking", date: hit.date, slot: hit.slot })}
        />
      )}

      <ToastView toast={toast} leaving={toastLeaving} />

      <SheetLeaving.Provider value={leaving}>
        <Fragment key={sheetSeq}>
          {sheet?.kind === "add" && (
            <AddSheet
              key={`${sheet.date}-${sheet.time ?? ""}`}
              copy={copy}
              view={view}
              initial={sheet}
              busy={frozen}
              onClose={closeSheet}
              onSubmit={({ mode, date, start, end, name }) =>
                run(
                  () =>
                    mode === "book"
                      ? api.addBooking(date, start, name)
                      : end
                        ? api.blockRange(date, start, endOf(end))
                        : api.blockSlot(date, start),
                  { inlineError: true, onSuccess: done },
                )
              }
              failureText={failureText}
            />
          )}
          {sheet?.kind === "booking" && (
            <BookingSheet
              copy={copy}
              date={sheet.date}
              slot={sheet.slot}
              demo={demo}
              busy={frozen}
              onClose={closeSheet}
              onCancel={() => cancelBooking(sheet.date, sheet.slot)}
              onDemoNotice={() => showToast(t.callDisabledInDemo)}
            />
          )}
          {sheet?.kind === "closed" && (
            <Sheet title={`${t.blocked} · ${sheet.from}-${sheet.to}`} dismissLabel={t.dismiss} onClose={closeSheet}>
              <p className="text-[15px] text-muted">{copy.dayLong(sheet.date)}</p>
              <PrimaryButton type="button" disabled={frozen} onClick={() => openRange(sheet.ids)}>
                {t.openRange}
              </PrimaryButton>
            </Sheet>
          )}
          {sheet?.kind === "day" && (
            <DaySheet
              copy={copy}
              day={sheet.day}
              settings={view.settings}
              busy={frozen}
              onClose={closeSheet}
              onToggle={() => void run(() => api.toggleClosure(sheet.day.date), { onSuccess: done })}
              onAdd={() => openSheet({ kind: "add", date: sheet.day.date, mode: "book" })}
            />
          )}
          {sheet?.kind === "settings" && (
            <SettingsSheet
              copy={copy}
              shopName={shopName}
              settings={view.settings}
              busy={frozen}
              onClose={closeSheet}
              onSubmit={(next) => void run(() => api.saveSettings(next), { onSuccess: done })}
            />
          )}
        </Fragment>
      </SheetLeaving.Provider>
    </div>
  );
}

function DaySection({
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

function ToastView({ toast, leaving }: { toast: Toast | null; leaving: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-20 flex justify-center px-4" aria-live="polite">
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={cx(
            "pointer-events-auto flex min-h-12 w-full max-w-[440px] items-center gap-2 rounded-lg py-1.5 pr-1.5 pl-4 shadow-[0_4px_8px_3px_rgb(0_0_0/0.15),0_1px_3px_rgb(0_0_0/0.3)]",
            leaving ? "animate-toast-out" : "animate-toast-in",
            toast.tone === "error" ? "bg-danger text-on-danger" : "bg-ink-soft text-white",
          )}
        >
          <p className="flex-1 py-1.5 text-[14px] leading-snug">{toast.text}</p>
          {toast.action &&
            (toast.action.href ? (
              <a href={toast.action.href} target="_blank" rel="noopener noreferrer" className="tap inline-flex h-11 shrink-0 items-center rounded-full px-3 text-[14px] font-medium text-[#a8c7fa]">
                {toast.action.label}
              </a>
            ) : (
              <button onClick={toast.action.onClick} className="tap inline-flex h-11 shrink-0 items-center rounded-full px-3 text-[14px] font-medium text-[#a8c7fa]">
                {toast.action.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

/**
 * Find a customer's booking by name or phone, for the call that starts with "when was I booked?".
 * A full screen over the agenda (which keeps its scroll), results as one grouped list.
 * Used several times a day, so it only fades in: nothing slides, nothing staggers.
 */
function SearchView({
  copy,
  days,
  query,
  inputRef,
  onQuery,
  onClose,
  onPick,
}: {
  copy: Copy;
  days: AgendaDay[];
  query: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onQuery: (query: string) => void;
  onClose: () => void;
  onPick: (hit: SearchHit) => void;
}) {
  const t = copy.app;
  const hits = searchBookings(days, query);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A booking sheet opened from a result closes first.
      if (event.key === "Escape" && !document.querySelector("[role=dialog]")) closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="absolute inset-0 z-20 flex animate-fade-in flex-col bg-paper text-ink">
      <div className="shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center gap-1 pr-4 pl-1">
          <button onClick={onClose} aria-label={t.back} className="tap grid h-12 w-12 shrink-0 place-items-center rounded-full">
            <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
          </button>
          <div className="relative min-w-0 flex-1">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchLabel}
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-11 w-full appearance-none rounded-full bg-fill pr-11 pl-4 text-[17px] text-ink placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  onQuery("");
                  inputRef.current?.focus();
                }}
                aria-label={t.clearSearch}
                className="tap absolute top-1 right-1 grid h-9 w-9 place-items-center rounded-full text-muted"
              >
                <X size={18} strokeWidth={2} aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-10">
        {!query.trim() ? (
          <p className="px-1 text-[15px] leading-snug text-muted">{t.searchHint(days.length)}</p>
        ) : hits.length === 0 ? (
          <p className="px-1 text-[15px] leading-snug text-muted">{t.searchEmpty}</p>
        ) : (
          <ul className="overflow-hidden rounded-2xl bg-fill">
            {hits.map((hit, i) => {
              const a = hit.slot.appointment!;
              return (
                <li key={a.id}>
                  {i > 0 && <div aria-hidden className="ml-4 border-t-[0.5px] border-line" />}
                  <button
                    onClick={() => onPick(hit)}
                    className={cx("tap-row flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left", hit.slot.isPast && "opacity-50")}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">{a.customerName}</span>
                      <span className="mt-0.5 block text-[14px] text-muted tabular-nums">
                        {copy.dayLong(hit.date)} · {hit.slot.time}
                      </span>
                    </span>
                    {a.source === "WHATSAPP" && <MessageCircle size={17} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />}
                    <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Past the top, a drag stretches less and less: real things slow down before they stop (Apple's rubber band). */
const rubberband = (distance: number, dimension: number) => (distance * dimension * 0.55) / (dimension + 0.55 * distance);

/** Stops a running animation where it is on screen, so the next move starts from what the eye sees. */
function freeze(el: HTMLElement) {
  for (const animation of el.getAnimations()) {
    try {
      animation.commitStyles();
    } catch {
      // Not rendered: nothing to keep.
    }
    animation.cancel();
  }
  el.getBoundingClientRect();
}

type Drag = { id: number; startY: number; lastY: number; lastT: number; velocity: number; offset: number };

function Sheet({ title, dismissLabel, onClose, children }: { title: string; dismissLabel: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const leaving = useContext(SheetLeaving);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Moves the panel and dims the scrim to match, straight on the DOM: this runs on every pointer move. */
  const place = (offset: number, ms: number) => {
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel || !scrim) return;
    panel.style.transition = ms ? `transform ${ms}ms ${EASE_DRAWER}` : "none";
    scrim.style.transition = ms ? `opacity ${ms}ms ease-out` : "none";
    panel.style.transform = offset ? `translateY(${offset}px)` : "none";
    scrim.style.opacity = String(1 - Math.min(1, Math.max(0, offset) / panel.offsetHeight));
  };

  // Leaving slides down from wherever the panel is now, so a released drag flows straight into the exit.
  useEffect(() => {
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!leaving || !panel || !scrim) return;
    drag.current = null;
    freeze(panel);
    freeze(scrim);
    panel.style.transition = `transform ${SHEET_EXIT_MS}ms ${EASE_DRAWER}`;
    panel.style.transform = "translateY(100%)";
    scrim.style.transition = `opacity ${SHEET_EXIT_MS}ms ease-out`;
    scrim.style.opacity = "0";
  }, [leaving]);

  // Drag by the grabber or the title row; the content below keeps its own scrolling.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (leaving || !panel || !scrim || !event.isPrimary || (event.target as HTMLElement).closest("button")) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone: the drag still tracks while it stays over the handle.
    }
    freeze(panel);
    freeze(scrim);
    const current = new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42;
    drag.current = { id: event.pointerId, startY: event.clientY - current, lastY: event.clientY, lastT: event.timeStamp, velocity: 0, offset: current };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const panel = panelRef.current;
    if (!d || !panel || event.pointerId !== d.id) return;
    const raw = event.clientY - d.startY;
    const offset = raw >= 0 ? raw : -rubberband(-raw, panel.offsetHeight);
    const dt = event.timeStamp - d.lastT;
    if (dt > 0) d.velocity = 0.7 * ((event.clientY - d.lastY) / dt) + 0.3 * d.velocity;
    d.lastY = event.clientY;
    d.lastT = event.timeStamp;
    d.offset = offset;
    place(offset, 0);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const panel = panelRef.current;
    if (!d || !panel || event.pointerId !== d.id) return;
    drag.current = null;
    // Apple's momentum projection: where the sheet would coast to with scroll-like deceleration (0.998).
    // A pause before lifting the finger means no flick.
    const velocity = event.timeStamp - d.lastT < 100 ? d.velocity : 0;
    const projected = d.offset + velocity * 499;
    if (event.type === "pointerup" && d.offset > 8 && projected > Math.min(panel.offsetHeight / 3, 160)) closeRef.current();
    else place(0, SHEET_SETTLE_MS);
  };

  return (
    <div className={cx("absolute inset-0 z-30 flex flex-col justify-end", leaving && "pointer-events-none")}>
      <div ref={scrimRef} className="absolute inset-0 animate-scrim-in bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[92%] animate-drawer-in flex-col rounded-t-[28px] bg-card shadow-sheet after:absolute after:inset-x-0 after:top-full after:h-40 after:bg-card"
      >
        <div onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} className="shrink-0 touch-none px-5 pt-2 select-none">
          <div className="mx-auto h-[5px] w-9 rounded-full bg-muted/35" aria-hidden />
          <div className="mt-2 flex items-center justify-between gap-3">
            <h2 id={titleId} className="truncate text-[20px] font-semibold tracking-[-0.015em]">
              {title}
            </h2>
            <button onClick={onClose} aria-label={dismissLabel} className="tap -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full">
              <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-fill text-muted">
                <X size={17} strokeWidth={2.5} aria-hidden />
              </span>
            </button>
          </div>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}

function PrimaryButton({ children, disabled, type = "submit", onClick }: { children: ReactNode; disabled?: boolean; type?: "submit" | "button"; onClick?: () => void }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="tap mt-6 h-14 w-full rounded-full bg-primary text-[16px] font-semibold text-on-primary [--tap-scale:0.98] disabled:bg-fill disabled:text-muted"
    >
      {children}
    </button>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-[14px] font-medium text-muted first:mt-0">{children}</p>;
}

interface AddInput {
  mode: Mode;
  date: string;
  start: string;
  end: string | null;
  name: string;
}

function AddSheet({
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

function BookingSheet({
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

function DaySheet({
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

function SettingsSheet({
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
