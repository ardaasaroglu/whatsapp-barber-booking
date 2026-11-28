"use client";

import { CheckCheck, List, RotateCcw, SendHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react";
import { handleEvent, type BotResult, type ListRow, type MessageContent, type OutboundMessage } from "@/core/bot";
import { COPY } from "@/core/copy";
import type { MemoryRepo } from "@/core/memory-repo";
import { istanbulTime } from "@/core/time";
import type { Locale } from "@/core/types";

/**
 * A WhatsApp-style chat that runs the real bot engine in the browser. It renders the exact
 * messages the server would send to Meta: text, reply buttons and list messages.
 */

type ListMessage = Extract<OutboundMessage, { type: "list" }>;

type ChatItem =
  | { id: string; from: "customer"; at: string; text: string }
  | { id: string; from: "bot"; at: string; message: OutboundMessage }
  | { id: string; from: "barber"; at: string; text: string }
  | { id: string; from: "note"; text: string };

export interface ChatHandle {
  barberSays: (text: string) => void;
}

export interface DemoCustomer {
  senderId: string;
  phone: string;
  name: string;
}

interface Props {
  repo: MemoryRepo;
  locale: Locale;
  shopName: string;
  customer: DemoCustomer;
  autoplay?: boolean;
  onReset: () => void;
  ref?: Ref<ChatHandle>;
}

const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");
const clock = (iso: string) => istanbulTime(new Date(iso));
const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function ChatSimulator({ repo, locale, shopName, customer, autoplay, onReset, ref }: Props) {
  const d = COPY[locale].demo;
  const [items, setItems] = useState<ChatItem[]>(() => [{ id: "c0", from: "note", text: d.startHint }]);
  const [typing, setTyping] = useState(false);
  const [openList, setOpenList] = useState<ListMessage | null>(null);
  const [draft, setDraft] = useState("");
  const seq = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoplayed = useRef(false);

  const push =useCallback((item: ChatItem) => setItems((list) => [...list, item]), []);
  const delay = useCallback((ms: number) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return pause(reduced ? 0 : ms);
  }, []);

  const send = useCallback(
    async (content: MessageContent, display: string): Promise<BotResult> => {
      const at = new Date();
      push({ id: `c${++seq.current}`, from: "customer", at: at.toISOString(), text: display });
      setTyping(true);
      const result = await handleEvent(
        repo,
        { kind: "message", messageId: `demo.${seq.current}.${at.getTime()}`, senderId: customer.senderId, phone: customer.phone, name: customer.name, content },
        { locale, now: at },
      );
      await delay(result.outcome === "replied" ? 520 : 260);
      setTyping(false);
      if (result.outcome === "replied") {
        for (const reply of result.replies) push({ id: `c${++seq.current}`, from: "bot", at: new Date().toISOString(), message: reply.message });
      } else if (result.outcome === "quiet") {
        push({ id: `c${++seq.current}`, from: "note", text: d.quiet });
      } else if (result.outcome === "paused") {
        push({ id: `c${++seq.current}`, from: "note", text: d.paused });
      }
      return result;
    },
    [customer, d, delay, locale, push, repo],
  );

  const barberSays = useCallback(
    async (text: string) => {
      const at = new Date();
      push({ id: `c${++seq.current}`, from: "barber", at: at.toISOString(), text });
      await handleEvent(repo, { kind: "echo", messageId: `demo.echo.${seq.current}.${at.getTime()}`, customerId: customer.senderId, customerPhone: customer.phone }, { locale, now: at });
      push({ id: `c${++seq.current}`, from: "note", text: d.takeover });
    },
    [customer, d, locale, push, repo],
  );

  useImperativeHandle(ref, () => ({ barberSays: (text) => void barberSays(text) }), [barberSays]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [items, typing]);

  // ?autoplay=1 plays the happy path (used for README screenshots).
  useEffect(() => {
    if (!autoplay || autoplayed.current) return;
    autoplayed.current = true;
    void (async () => {
      const first = await send({ type: "text", text: d.helloText }, d.helloText);
      const days = first.replies[0]?.message;
      if (days?.type !== "list") return;
      const day = days.sections[0].rows[1] ?? days.sections[0].rows[0];
      const second = await send({ type: "reply", id: day.id, title: day.title }, day.title);
      const times = second.replies[0]?.message;
      if (times?.type !== "list") return;
      const time = times.sections[0].rows[3] ?? times.sections[0].rows[0];
      await send({ type: "reply", id: time.id, title: time.title }, time.title);
    })();
  }, [autoplay, d, send]);

  const tapRow = (row: ListRow) => {
    setOpenList(null);
    void send({ type: "reply", id: row.id, title: row.title }, row.title);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void send({ type: "text", text }, text);
  };

  const chips = [
    { key: "hello", label: d.chipHello },
    { key: "book", label: d.chipBook },
    { key: "thanks", label: d.chipThanks },
    { key: "voice", label: d.chipVoice },
    { key: "barber", label: d.chipBarber },
  ] as const;

  const runChip = (key: (typeof chips)[number]["key"]) => {
    if (key === "hello") void send({ type: "text", text: d.helloText }, d.helloText);
    if (key === "book") void send({ type: "text", text: d.bookText }, d.bookText);
    if (key === "thanks") void send({ type: "text", text: d.thanksText }, d.thanksText);
    if (key === "voice") void send({ type: "media", mediaType: "audio" }, d.voiceLabel);
    if (key === "barber") void barberSays(d.barberText);
  };

  return (
    <div className="relative flex h-full flex-col bg-chat-bg">
      <div className="flex shrink-0 items-center gap-3 bg-chat-bar px-4 pt-4 pb-3 text-white">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper text-[16px] font-bold text-chat-bar">{shopName.slice(0, 1)}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] leading-tight font-semibold">{shopName}</p>
          <p className="text-[13px] text-white/85">{typing ? d.typing : d.online}</p>
        </div>
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold">{d.simulated}</span>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain px-3 py-3" aria-live="polite">
        <div className="flex flex-col gap-2">
          {items.map((item) => {
            if (item.from === "note") {
              return (
                <p key={item.id} className="mx-auto my-1 max-w-[88%] rounded-lg bg-white/85 px-3 py-1.5 text-center text-[13px] leading-snug text-chat-meta shadow-sm">
                  {item.text}
                </p>
              );
            }
            if (item.from === "customer") {
              return (
                <div key={item.id} className="ml-auto max-w-[80%] rounded-2xl rounded-tr-md bg-chat-out px-3 pt-2 pb-1.5 shadow-sm">
                  <p className="text-[15px] leading-snug whitespace-pre-wrap">{item.text}</p>
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-[12px] text-chat-meta">
                    {clock(item.at)}
                    <CheckCheck size={15} className="text-[#2f8fd8]" aria-hidden />
                  </p>
                </div>
              );
            }
            if (item.from === "barber") {
              return (
                <div key={item.id} className="mr-auto max-w-[85%] rounded-2xl rounded-tl-md bg-white px-3 pt-2 pb-1.5 shadow-sm">
                  <p className="text-[12px] font-semibold text-accent">{d.barberLabel}</p>
                  <p className="text-[15px] leading-snug whitespace-pre-wrap">{item.text}</p>
                  <p className="mt-0.5 text-right text-[12px] text-chat-meta">{clock(item.at)}</p>
                </div>
              );
            }
            return <BotBubble key={item.id} message={item.message} at={item.at} onOpenList={setOpenList} onButton={(b) => void send({ type: "reply", id: b.id, title: b.title }, b.title)} />;
          })}
          {typing && (
            <div className="mr-auto rounded-2xl rounded-tl-md bg-white px-4 py-3 shadow-sm" aria-label={d.typing}>
              <span className="flex gap-1" aria-hidden>
                <span className="h-2 w-2 animate-pulse rounded-full bg-chat-meta/60" />
                <span className="h-2 w-2 animate-pulse rounded-full bg-chat-meta/60 [animation-delay:150ms]" />
                <span className="h-2 w-2 animate-pulse rounded-full bg-chat-meta/60 [animation-delay:300ms]" />
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-3 pt-1 pb-2">
        {chips.map((chip) => (
          <button key={chip.key} onClick={() => runChip(chip.key)} className="press h-11 shrink-0 rounded-full bg-white px-4 text-[14px] font-semibold text-chat-link shadow-sm">
            {chip.label}
          </button>
        ))}
        <button onClick={onReset} aria-label={d.chipReset} className="press flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-[14px] font-semibold text-ink shadow-sm">
          <RotateCcw size={16} aria-hidden />
          {d.chipReset}
        </button>
      </div>

      <form onSubmit={submit} className="flex shrink-0 items-center gap-2 px-3 pb-4">
        <label htmlFor="chat-input" className="sr-only">
          {d.inputPlaceholder}
        </label>
        <input
          id="chat-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={d.inputPlaceholder}
          autoComplete="off"
          className="h-12 min-w-0 flex-1 rounded-full bg-white px-5 text-[16px] shadow-sm outline-none placeholder:text-chat-meta"
        />
        <button type="submit" aria-label={d.send} className="press grid h-12 w-12 shrink-0 place-items-center rounded-full bg-chat-bar text-white">
          <SendHorizontal size={20} aria-hidden />
        </button>
      </form>

      {openList && <ListSheet message={openList} closeLabel={d.closeList} onPick={tapRow} onClose={() => setOpenList(null)} />}
    </div>
  );
}

function BotBubble({
  message,
  at,
  onOpenList,
  onButton,
}: {
  message: OutboundMessage;
  at: string;
  onOpenList: (m: ListMessage) => void;
  onButton: (b: { id: string; title: string }) => void;
}) {
  return (
    <div className="mr-auto w-[85%]">
      <div className="rounded-2xl rounded-tl-md bg-white shadow-sm">
        <div className="px-3 pt-2 pb-1.5">
          <p className="text-[15px] leading-snug whitespace-pre-wrap">{message.body}</p>
          {message.type !== "text" && message.footer && <p className="mt-1.5 text-[13px] leading-snug text-chat-meta">{message.footer}</p>}
          <p className="mt-0.5 text-right text-[12px] text-chat-meta">{clock(at)}</p>
        </div>
        {message.type === "list" && (
          <button
            onClick={() => onOpenList(message)}
            className="press flex h-12 w-full items-center justify-center gap-2 border-t border-[#e6ebee] text-[15px] font-semibold text-chat-link"
          >
            <List size={18} aria-hidden />
            {message.button}
          </button>
        )}
      </div>
      {message.type === "buttons" && (
        <div className="mt-1 flex flex-col gap-1">
          {message.buttons.map((b) => (
            <button key={b.id} onClick={() => onButton(b)} className="press h-12 rounded-xl bg-white text-[15px] font-semibold text-chat-link shadow-sm">
              {b.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ListSheet({ message, closeLabel, onPick, onClose }: { message: ListMessage; closeLabel: string; onPick: (row: ListRow) => void; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-end">
      <div className="absolute inset-0 animate-fade-in bg-black/35" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={message.button} className="relative max-h-[78%] animate-sheet-in overflow-y-auto rounded-t-3xl bg-white pb-4">
        <div className="sticky top-0 flex items-center gap-2 border-b border-[#e6ebee] bg-white px-2 py-2">
          <button onClick={onClose} aria-label={closeLabel} className="press grid h-12 w-12 place-items-center rounded-full">
            <X size={22} aria-hidden />
          </button>
          <p className="text-[16px] font-semibold">{message.button}</p>
        </div>
        {message.sections.map((section) => (
          <div key={section.title}>
            <p className="px-5 pt-4 pb-1 text-[13px] font-semibold text-chat-link">{section.title}</p>
            {section.rows.map((row) => (
              <button key={row.id} onClick={() => onPick(row)} className={cx("press flex min-h-14 w-full items-center gap-3 px-5 py-2.5 text-left")}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] leading-snug">{row.title}</span>
                  {row.description && <span className="block text-[13px] leading-snug text-chat-meta">{row.description}</span>}
                </span>
                <span className="h-5 w-5 shrink-0 rounded-full border-2 border-[#8696a0]" aria-hidden />
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
