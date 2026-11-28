import type { MemoryRepo } from "@/core/memory-repo";
import { bookableTimes, closedReason } from "@/core/slots";
import { addDays, istanbulDate, toIso } from "@/core/time";
import type { Locale } from "@/core/types";

const NAMES: Record<Locale, string[]> = {
  tr: ["Berk Yılmaz", "Emre", "Can Demir", "Kerem", "Mert Aydın", "Onur", "Selim Kaya", "Tolga"],
  en: ["Sam", "Leo", "Max", "Noah", "Ben", "Eli", "Tom", "Jay"],
};

/** A believable week: a few WhatsApp and phone bookings and one closed slot, all in the future. */
export async function seedDemo(repo: MemoryRepo, now: Date, locale: Locale): Promise<void> {
  const settings = await repo.getSettings();
  const today = istanbulDate(now);
  const days: string[] = [];
  for (let i = 0; days.length < 3 && i < 10; i++) {
    const date = addDays(today, i);
    if (!closedReason(date, settings, new Set()) && bookableTimes(date, settings, [], now, null).length > 6) days.push(date);
  }

  const plan = [
    [1, 2, 5, 8, 11],
    [0, 3, 4, 8, 13, 16],
    [2, 6, 10],
  ];
  let n = 0;
  for (const [dayIndex, date] of days.entries()) {
    const free = bookableTimes(date, settings, [], now, null);
    for (const [k, index] of (plan[dayIndex] ?? []).entries()) {
      const time = free[index];
      if (!time) continue;
      if (dayIndex === 0 && k === 3) {
        await repo.createBlocks([toIso(date, time)]);
        continue;
      }
      n += 1;
      const viaWhatsApp = k % 2 === 0;
      await repo.createAppointment({
        startTime: toIso(date, time),
        customerName: NAMES[locale][n % NAMES[locale].length],
        customerPhone: viaWhatsApp ? `90555000${1000 + n}` : null,
        waSenderId: viaWhatsApp ? `US.demo.${n}` : null,
        type: "BOOKING",
        source: viaWhatsApp ? "WHATSAPP" : "BARBER",
      });
    }
  }
}
