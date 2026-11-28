"use client";

import { X } from "lucide-react";
import { createContext, useContext, useEffect, useId, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cx, EASE_DRAWER, SHEET_EXIT_MS, SHEET_SETTLE_MS } from "./shared";

/** True while the open sheet slides away, so every sheet leaves along the path it came in on. */
export const SheetLeaving = createContext(false);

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

export function Sheet({ title, dismissLabel, onClose, children }: { title: string; dismissLabel: string; onClose: () => void; children: ReactNode }) {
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

export function PrimaryButton({ children, disabled, type = "submit", onClick }: { children: ReactNode; disabled?: boolean; type?: "submit" | "button"; onClick?: () => void }) {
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

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-[14px] font-medium text-muted first:mt-0">{children}</p>;
}
