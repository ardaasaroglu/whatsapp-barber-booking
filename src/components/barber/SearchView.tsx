"use client";

import { ArrowLeft, ChevronRight, MessageCircle, X } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import type { Copy } from "@/core/copy";
import { searchBookings, type SearchHit } from "@/core/search";
import type { AgendaDay } from "@/core/service";
import { cx } from "./shared";

/**
 * Find a customer's booking by name or phone, for the call that starts with "when was I booked?".
 * A full screen over the agenda (which keeps its scroll), results as one grouped list.
 * Used several times a day, so it only fades in: nothing slides, nothing staggers.
 */
export function SearchView({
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
