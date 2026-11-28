import type { MemoryRepo } from "@/core/memory-repo";
import * as service from "@/core/service";
import type { Locale } from "@/core/types";
import type { ActionResult, ScheduleApi } from "./api-client";

const plain = (result: service.ServiceResult): ActionResult =>
  result.ok ? (result as ActionResult) : { ok: false, message: result.message, code: result.code };

/** The barber app's API, served by the same use cases as the server, over an in-browser store. */
export function createDemoApi(repo: MemoryRepo, locale: Locale): ScheduleApi {
  return {
    getAgenda: () => service.getAgenda(repo, new Date()),
    getSchedule: (date) => service.getSchedule(repo, date, new Date()),
    addBooking: async (date, time, name) => plain(await service.addBooking(repo, { date, time, name }, new Date(), locale)),
    blockSlot: async (date, time) => plain(await service.blockSlot(repo, { date, time }, new Date(), locale)),
    blockRange: async (date, from, to) => plain(await service.blockRange(repo, { date, from, to }, new Date(), locale)),
    cancel: async (id) => plain(await service.cancelAppointment(repo, id, locale)),
    toggleClosure: async (date) => plain(await service.toggleClosure(repo, date, locale)),
    saveSettings: async (settings) => plain(await service.updateSettings(repo, settings, locale)),
    subscribe: (listener) => repo.subscribe(listener),
  };
}
