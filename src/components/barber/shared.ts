import type { AgendaDay } from "@/core/service";
import type { DaySlot } from "@/core/slots";
import { minutesOf, SLOT_MINUTES, timeOfMinutes } from "@/core/time";
import type { ActionResult } from "@/lib/api-client";

export type Mode = "book" | "close";

export type SheetState =
  | null
  | { kind: "add"; date: string; time?: string; mode: Mode }
  | { kind: "booking"; date: string; slot: DaySlot }
  | { kind: "closed"; date: string; from: string; to: string; ids: string[] }
  | { kind: "day"; day: AgendaDay }
  | { kind: "settings" };

export type Failed = Extract<ActionResult, { ok: false }>;
export type Succeeded = Extract<ActionResult, { ok: true }>;

export interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error";
  action?: ToastAction;
}

export const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");
export const endOf = (time: string) => timeOfMinutes(minutesOf(time) + SLOT_MINUTES);

export const TOAST_EXIT_MS = 180;
export const SHEET_EXIT_MS = 260;
export const SHEET_SETTLE_MS = 320;
export const EASE_DRAWER = "cubic-bezier(0.32, 0.72, 0, 1)";
