import { describe, expect, it } from "vitest";
import { isDeletionRequest } from "@/core/bot";
import { MemoryRepo } from "@/core/memory-repo";
import { toIso } from "@/core/time";
import { buttonsOf, CUSTOMER, echo, media, minutes, MON_10, only, rowsOf, send, tap, text } from "./helpers";

describe("WhatsApp bot", () => {
  it("answers a first message with the next open days and skips the weekly day off", async () => {
    const repo = new MemoryRepo();
    const reply = only(await send(repo, text("Merhaba")));
    const rows = rowsOf(reply);
    expect(reply.type === "list" && reply.body).toContain("Merhaba Ahmet!");
    expect(rows).toHaveLength(7);
    expect(rows[0]).toMatchObject({ id: "d:2026-11-30", title: "Bugün (Pazartesi)" });
    expect(rows[1]).toMatchObject({ id: "d:2026-12-01", title: "Yarın (Salı)" });
    expect(rows.map((r) => r.id)).not.toContain("d:2026-12-06"); // Sunday
  });

  it("books in two taps: day, then time", async () => {
    const repo = new MemoryRepo();
    await send(repo, text("Merhaba"));

    const times = only(await send(repo, tap("d:2026-11-30")));
    const rows = rowsOf(times);
    expect(times.type === "list" && times.body).toContain("Boş saatler: 10:30, 11:00");
    expect(rows[0]).toMatchObject({ id: "t:2026-11-30T10:30", title: "10:30" }); // 10:00 is under 15 minutes away
    expect(rows).toHaveLength(10);
    expect(rows[9]).toMatchObject({ id: "n:2026-11-30:9" });

    const confirmation = only(await send(repo, tap("t:2026-11-30T14:30")));
    expect(confirmation.type === "buttons" && confirmation.body).toContain("Randevunuz onaylandı");
    expect(buttonsOf(confirmation).map((b) => b.id)[0]).toBe("chg");

    const booked = await repo.listConfirmed(toIso("2026-11-30", "00:00"), toIso("2026-12-01", "00:00"));
    expect(booked).toHaveLength(1);
    expect(booked[0]).toMatchObject({
      startTime: toIso("2026-11-30", "14:30"),
      source: "WHATSAPP",
      waSenderId: CUSTOMER.senderId,
      customerPhone: CUSTOMER.phone,
      customerName: "Ahmet Yılmaz",
    });
  });

  it("pages through later times with the next row", async () => {
    const repo = new MemoryRepo();
    const page = rowsOf(only(await send(repo, tap("n:2026-11-30:9"))));
    expect(page[0].title).toBe("15:00");
    expect(page.at(-1)?.title).toBe("19:30");
    expect(page.some((r) => r.id.startsWith("n:"))).toBe(false);
  });

  it("ignores a webhook delivered twice", async () => {
    const repo = new MemoryRepo();
    const event = tap("t:2026-11-30T14:30");
    only(await send(repo, event));
    const again = await send(repo, event);
    expect(again).toEqual({ outcome: "duplicate", replies: [] });
    expect(await repo.listConfirmed(toIso("2026-11-30", "00:00"), toIso("2026-12-01", "00:00"))).toHaveLength(1);
  });

  it("leaves mid-conversation chat to the barber, but wakes up on a keyword", async () => {
    const repo = new MemoryRepo();
    only(await send(repo, text("Merhaba")));
    expect(await send(repo, text("Teşekkürler abi"), minutes(MON_10, 2))).toEqual({ outcome: "quiet", replies: [] });
    expect(only(await send(repo, text("RANDEVU almak istiyorum"), minutes(MON_10, 3))).type).toBe("list");
  });

  it("answers a voice note at the start of a conversation only", async () => {
    const repo = new MemoryRepo();
    expect(only(await send(repo, media("audio"))).type).toBe("list");
    expect((await send(repo, media("audio"), minutes(MON_10, 2))).outcome).toBe("quiet");
  });

  it("greets again after 6 quiet hours", async () => {
    const repo = new MemoryRepo();
    only(await send(repo, text("Merhaba")));
    expect((await send(repo, text("tamam"), minutes(MON_10, 10))).outcome).toBe("quiet");
    expect(only(await send(repo, text("selam"), minutes(MON_10, 7 * 60))).type).toBe("list");
  });

  it("refreshes the times when a slot was taken a moment earlier", async () => {
    const repo = new MemoryRepo();
    await repo.createAppointment({
      startTime: toIso("2026-11-30", "14:30"),
      customerName: "Mehmet",
      customerPhone: null,
      waSenderId: null,
      type: "BOOKING",
      source: "BARBER",
    });
    const reply = only(await send(repo, tap("t:2026-11-30T14:30")));
    expect(reply.type === "list" && reply.body).toContain("14:30 az önce doldu");
    expect(rowsOf(reply).map((r) => r.title)).not.toContain("14:30");
    expect(await repo.findActiveBooking(CUSTOMER.senderId, MON_10.toISOString())).toBeNull();
  });

  it("replaces the old booking when the customer changes time", async () => {
    const repo = new MemoryRepo();
    only(await send(repo, tap("t:2026-11-30T14:30")));
    const days = only(await send(repo, tap("chg")));
    expect(days.type === "list" && days.body).toContain("eski randevunuz kendiliğinden iptal olur");

    const confirmation = only(await send(repo, tap("t:2026-12-01T11:00")));
    expect(confirmation.type === "buttons" && confirmation.body).toContain("Önceki randevunuz (30 Kasım Pazartesi, saat 14:30) iptal edildi");
    const active = await repo.listConfirmed(toIso("2026-11-30", "00:00"), toIso("2026-12-02", "00:00"));
    expect(active.map((a) => a.startTime)).toEqual([toIso("2026-12-01", "11:00")]);
  });

  it("cancels from the confirmation button and offers the days again", async () => {
    const repo = new MemoryRepo();
    const confirmation = only(await send(repo, tap("t:2026-11-30T14:30")));
    const cancelId = buttonsOf(confirmation)[1].id;

    const afterCancel = only(await send(repo, tap(cancelId)));
    expect(afterCancel.type === "list" && afterCancel.body).toContain("Randevunuz iptal edildi");
    expect(await repo.findActiveBooking(CUSTOMER.senderId, MON_10.toISOString())).toBeNull();

    const stale = only(await send(repo, tap(cancelId)));
    expect(stale.type === "list" && stale.body).toContain("zaten iptal edilmiş");
  });

  it("shows an existing booking instead of the days", async () => {
    const repo = new MemoryRepo();
    only(await send(repo, tap("t:2026-12-01T11:00")));
    const card = only(await send(repo, text("Merhaba"), minutes(MON_10, 8 * 60)));
    expect(card.type === "buttons" && card.body).toContain("Randevunuz var: 1 Aralık Salı, saat 11:00");
  });

  it("makes no unprompted reply for 30 minutes after the barber writes by hand", async () => {
    const repo = new MemoryRepo();
    expect((await send(repo, echo())).outcome).toBe("takeover"); // the barber writes first
    expect((await send(repo, text("Tamam abi"), minutes(MON_10, 5))).outcome).toBe("paused"); // no greeting over the barber
    expect((await send(repo, media("audio"), minutes(MON_10, 6))).outcome).toBe("paused");
  });

  it("still answers explicit requests while the barber is in the chat", async () => {
    const repo = new MemoryRepo();
    await send(repo, echo());
    const reply = only(await send(repo, text("randevu"), minutes(MON_10, 2)));
    expect(reply.type === "list" && reply.body).not.toContain("Merhaba"); // no greeting mid-conversation
    expect(only(await send(repo, tap("d:2026-12-01"), minutes(MON_10, 3))).type).toBe("list");
  });

  it("skips closed days and recovers from a stale tap on one", async () => {
    const repo = new MemoryRepo();
    await repo.setClosure("2026-12-01", true);
    const rows = rowsOf(only(await send(repo, text("Merhaba"))));
    expect(rows.map((r) => r.id)).not.toContain("d:2026-12-01");

    const stale = only(await send(repo, tap("d:2026-12-01")));
    expect(stale.type === "list" && stale.body).toContain("Bu gün artık uygun değil");
  });

  it("skips a fully booked day", async () => {
    const repo = new MemoryRepo();
    const starts = Array.from({ length: 22 }, (_, i) => new Date(Date.parse(toIso("2026-11-30", "09:00")) + i * 1_800_000).toISOString());
    await repo.createBlocks(starts);
    const rows = rowsOf(only(await send(repo, text("Merhaba"))));
    expect(rows[0].id).toBe("d:2026-12-01");
  });

  it("keeps English copy within WhatsApp limits", async () => {
    const repo = new MemoryRepo();
    const days = only(await send(repo, text("Hi"), MON_10, "en"));
    expect(rowsOf(days)[0].title).toBe("Today (Monday)");
    only(await send(repo, tap("d:2026-12-02"), MON_10, "en"));
    const confirmation = only(await send(repo, tap("t:2026-12-02T09:00"), MON_10, "en"));
    expect(confirmation.type === "buttons" && confirmation.body).toContain("You're booked");
  });
});

describe("deletion on request (the privacy notice's promise)", () => {
  it("asks once, then deletes the customer's bookings and contact", async () => {
    const repo = new MemoryRepo();
    only(await send(repo, tap("t:2026-12-01T11:00")));

    const prompt = only(await send(repo, text("Verilerimi silin lütfen"), minutes(MON_10, 1)));
    expect(prompt.type === "buttons" && prompt.body).toContain("silinsin mi?");
    expect(buttonsOf(prompt).map((b) => b.id)).toEqual(["fgt:yes", "fgt:no"]);
    expect(await repo.findActiveBooking(CUSTOMER.senderId, MON_10.toISOString())).not.toBeNull(); // nothing gone yet

    const done = only(await send(repo, tap("fgt:yes"), minutes(MON_10, 2)));
    expect(done).toEqual({ type: "text", body: expect.stringContaining("Kayıtlarınız silindi") });
    expect(await repo.findActiveBooking(CUSTOMER.senderId, MON_10.toISOString())).toBeNull();
    expect(await repo.getContact(CUSTOMER.senderId)).toBeNull();
  });

  it("keeps everything when the customer changes their mind", async () => {
    const repo = new MemoryRepo();
    only(await send(repo, tap("t:2026-12-01T11:00")));
    only(await send(repo, text("verilerimi sil"), minutes(MON_10, 1)));
    const kept = only(await send(repo, tap("fgt:no"), minutes(MON_10, 2)));
    expect(kept.type === "buttons" && kept.body).toContain("Tamam, kayıtlarınız duruyor.");
    expect(await repo.findActiveBooking(CUSTOMER.senderId, MON_10.toISOString())).not.toBeNull();
  });

  it("answers even while the barber is in the chat, in either language", async () => {
    const repo = new MemoryRepo();
    await send(repo, echo());
    expect(buttonsOf(only(await send(repo, text("delete my data"), minutes(MON_10, 1)))).map((b) => b.id)).toEqual(["fgt:yes", "fgt:no"]);
    expect(isDeletionRequest(text("Verilerimi sil"), "en")).toBe(true);
    expect(isDeletionRequest(tap("fgt:yes"), "tr")).toBe(true);
    expect(isDeletionRequest(text("randevu"), "tr")).toBe(false);
  });
});
