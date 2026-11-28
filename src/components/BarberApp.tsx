"use client";

import { Plus, Search, Settings as SettingsIcon } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { COPY } from "@/core/copy";
import type { AgendaView } from "@/core/service";
import type { DaySlot } from "@/core/slots";
import { addDays, istanbulDate, istanbulTime, weekdayOf } from "@/core/time";
import type { Appointment, Locale } from "@/core/types";
import { AuthRequiredError, whatsAppLink, type ActionResult, type ScheduleApi } from "@/lib/api-client";
import { AddSheet } from "./barber/AddSheet";
import { BookingSheet } from "./barber/BookingSheet";
import { DaySection } from "./barber/DaySection";
import { DaySheet } from "./barber/DaySheet";
import { SearchView } from "./barber/SearchView";
import { SettingsSheet } from "./barber/SettingsSheet";
import { PrimaryButton, Sheet, SheetLeaving } from "./barber/Sheet";
import { ToastView } from "./barber/ToastView";
import { cx, endOf, SHEET_EXIT_MS, TOAST_EXIT_MS, type Failed, type SheetState, type Succeeded, type Toast, type ToastAction } from "./barber/shared";

/**
 * The barber's single screen, modeled on a phone calendar's agenda: one scrolling list of days,
 * bookings as cards, closed time as a gray block, free time as a quiet line, a "now" line, and one +
 * button in the thumb zone. Every action lives in a bottom sheet, so the list stays calm.
 * The chrome follows Apple's rules: a translucent bar the list scrolls under (no hard divider),
 * filled controls instead of outlines, feedback on touch-down, and sheets you can drag away
 * that leave the way they came in.
 */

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

const POLL_MS = 60_000;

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
