import type { AgendaView, ScheduleView } from "@/core/service";
import type { Appointment, Settings } from "@/core/types";

export type ActionResult =
  | { ok: true; message?: string; appointment?: Appointment; closed?: boolean; blocked?: number }
  | { ok: false; message: string; code?: string };

/** Everything the barber app needs. The live app talks HTTP; the demo talks to an in-browser store. */
export interface ScheduleApi {
  getAgenda(): Promise<AgendaView>;
  getSchedule(date: string | null): Promise<ScheduleView>;
  addBooking(date: string, time: string, name: string): Promise<ActionResult>;
  blockSlot(date: string, time: string): Promise<ActionResult>;
  blockRange(date: string, from: string, to: string): Promise<ActionResult>;
  cancel(id: string): Promise<ActionResult>;
  toggleClosure(date: string): Promise<ActionResult>;
  saveSettings(settings: Settings): Promise<ActionResult>;
  /** Push updates (demo). Without it the app polls. */
  subscribe?(listener: () => void): () => void;
}

export class AuthRequiredError extends Error {
  constructor() {
    super("AUTH_REQUIRED");
  }
}

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (response.status === 401) throw new AuthRequiredError();
  const data: unknown = await response.json().catch(() => null);
  return { response, data };
}

async function action(url: string, method: string, body: unknown): Promise<ActionResult> {
  try {
    const { data } = await request(url, { method, body: JSON.stringify(body) });
    return (data as ActionResult) ?? { ok: false, message: "", code: "NETWORK" };
  } catch (error) {
    if (error instanceof AuthRequiredError) throw error;
    return { ok: false, message: "", code: "NETWORK" };
  }
}

export function createHttpApi(): ScheduleApi {
  return {
    async getAgenda() {
      const { response, data } = await request("/api/agenda");
      if (!response.ok) throw new Error("Failed to load the agenda");
      return data as AgendaView;
    },
    async getSchedule(date) {
      const { response, data } = await request(`/api/schedule${date ? `?date=${encodeURIComponent(date)}` : ""}`);
      if (!response.ok) throw new Error("Failed to load the schedule");
      return data as ScheduleView;
    },
    addBooking: (date, time, name) => action("/api/slots", "POST", { action: "book", date, time, name }),
    blockSlot: (date, time) => action("/api/slots", "POST", { action: "block", date, time }),
    blockRange: (date, from, to) => action("/api/slots", "POST", { action: "blockRange", date, from, to }),
    cancel: (id) => action(`/api/slots/${encodeURIComponent(id)}`, "PATCH", { status: "CANCELLED" }),
    toggleClosure: (date) => action("/api/shop-closures", "POST", { date }),
    saveSettings: (settings) => action("/api/settings", "PUT", settings),
  };
}

export async function signIn(pin: string): Promise<{ ok: boolean; code?: string }> {
  try {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; code?: string } | null;
    return { ok: Boolean(data?.ok), code: data?.code ?? (response.ok ? undefined : "SERVER") };
  } catch {
    return { ok: false, code: "NETWORK" };
  }
}

/** WhatsApp deep link, optionally with a prefilled message, sent from the barber's own app (free, no template). */
export function whatsAppLink(phone: string, message?: string): string {
  const base = `https://wa.me/${phone.replace(/\D/g, "")}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
