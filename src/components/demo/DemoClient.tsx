"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COPY } from "@/core/copy";
import { MemoryRepo } from "@/core/memory-repo";
import type { Appointment, Locale } from "@/core/types";
import type { ScheduleApi } from "@/lib/api-client";
import { createDemoApi } from "@/lib/demo-api";
import { seedDemo } from "@/lib/demo-seed";
import { AppMark } from "../AppMark";
import { BarberApp } from "../BarberApp";
import { ChatSimulator, type ChatHandle, type DemoCustomer } from "./ChatSimulator";
import { PhoneFrame } from "./PhoneFrame";

export const REPO_URL = "https://github.com/ardaasaroglu/whatsapp-barber-booking";

const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" ");

interface DemoState {
  repo: MemoryRepo;
  api: ScheduleApi;
  locale: Locale;
  run: number;
}

/** Customer chat and barber app side by side, sharing one in-browser store. */
export function DemoClient({ defaultLocale, shopName }: { defaultLocale: Locale; shopName: string }) {
  const [locale, setLocale] = useState<Locale>(defaultLocale);
  const [state, setState] = useState<DemoState | null>(null);
  const [panel, setPanel] = useState<"customer" | "barber">("customer");
  const [autoplay, setAutoplay] = useState(false);
  const chatRef = useRef<ChatHandle>(null);
  const d = COPY[locale].demo;

  const customer = useMemo<DemoCustomer>(() => ({ senderId: "US.demo.customer", phone: "905550000001", name: d.customerName }), [d.customerName]);

  const [resets, setResets] = useState(0);
  const [ready, setReady] = useState(false);
  const [bare, setBare] = useState(false);

  // URL options: ?lang=en|tr, ?view=barber, ?autoplay=1 (plays the happy path),
  // ?bare=1 (one panel, full screen, no page chrome: for phones and screenshots).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const timer = window.setTimeout(() => {
      const lang = params.get("lang");
      if (lang === "en" || lang === "tr") setLocale(lang);
      if (params.get("view") === "barber") setPanel("barber");
      setAutoplay(params.get("autoplay") === "1");
      setBare(params.get("bare") === "1");
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Full-screen mode is the app itself: the page behind it (and behind Safari's toolbar) takes its colors.
  useEffect(() => {
    if (!bare) return;
    document.documentElement.classList.add("barber-root");
    return () => document.documentElement.classList.remove("barber-root");
  }, [bare]);

  // A fresh seeded store on first load, on every language switch and on Reset.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const repo = new MemoryRepo();
    void seedDemo(repo, new Date(), locale).then(() => {
      if (cancelled) return;
      setState((previous) => ({ repo, api: createDemoApi(repo, locale), locale, run: (previous?.run ?? 0) + 1 }));
    });
    return () => {
      cancelled = true;
    };
  }, [locale, resets, ready]);

  const notify = useCallback((_appointment: Appointment, message: string) => {
    chatRef.current?.barberSays(message);
    setPanel("customer");
  }, []);
  const canNotify = useCallback((appointment: Appointment) => appointment.waSenderId === customer.senderId, [customer.senderId]);

  const chat = state && (
    <ChatSimulator
      key={`chat-${state.run}`}
      ref={chatRef}
      repo={state.repo}
      locale={state.locale}
      shopName={shopName}
      customer={customer}
      autoplay={autoplay && state.run === 1}
      onReset={() => setResets((n) => n + 1)}
    />
  );
  const barber = state && (
    <BarberApp key={`barber-${state.run}`} api={state.api} locale={state.locale} shopName={shopName} demo onNotifyCustomer={notify} canNotify={canNotify} />
  );

  if (bare) return <div className="h-dvh">{panel === "barber" ? barber : chat}</div>;

  return (
    <div className="min-h-dvh bg-[#e9e4dc]">
      <div className="mx-auto max-w-[1080px] px-4 py-8 sm:px-6 lg:py-12">
        <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-[640px]">
            <div className="flex items-center gap-3">
              <AppMark size={40} />
              <span className="text-[14px] font-semibold text-muted">{shopName}</span>
            </div>
            <h1 className="mt-5 text-[30px] leading-[1.1] font-semibold tracking-[-0.025em] text-balance sm:text-[40px]">{d.title}</h1>
            <p className="mt-3 text-[16px] leading-relaxed text-muted">{d.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label={d.languageLabel} className="flex rounded-full bg-card p-1 shadow-sm">
              {(["en", "tr"] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => setLocale(l)}
                  aria-pressed={locale === l}
                  className={cx("press h-11 min-w-14 rounded-full px-4 text-[14px] font-semibold uppercase", locale === l ? "bg-ink text-white" : "text-ink")}
                >
                  {l}
                </button>
              ))}
            </div>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="press inline-flex h-12 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-white">
              {d.sourceLink}
              <ExternalLink size={16} aria-hidden />
            </a>
          </div>
        </header>

        <div role="group" aria-label={d.toggleLabel} className="mt-6 grid grid-cols-2 rounded-2xl bg-card p-1 shadow-sm lg:hidden">
          {(["customer", "barber"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPanel(p)}
              aria-pressed={panel === p}
              className={cx("press h-12 rounded-xl text-[15px] font-semibold", panel === p ? "bg-ink text-white" : "text-ink")}
            >
              {p === "customer" ? d.customerCaption.split(" · ")[0] : d.barberCaption.split(" · ")[0]}
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-10 lg:mt-10 lg:grid-cols-2 lg:gap-8">
          <figure className={cx("min-w-0", panel !== "customer" && "hidden lg:block")}>
            <figcaption className="mb-3 text-center text-[14px] font-semibold text-muted">{d.customerCaption}</figcaption>
            <PhoneFrame>{chat}</PhoneFrame>
          </figure>
          <figure className={cx("min-w-0", panel !== "barber" && "hidden lg:block")}>
            <figcaption className="mb-3 text-center text-[14px] font-semibold text-muted">{d.barberCaption}</figcaption>
            <PhoneFrame>{barber}</PhoneFrame>
          </figure>
        </div>

        <section className="mx-auto mt-12 max-w-[720px] rounded-3xl bg-card p-6 shadow-sm sm:p-8">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{d.tryTitle}</h2>
          <ol className="mt-4 flex flex-col gap-3">
            {d.trySteps.map((step, i) => (
              <li key={step} className="flex gap-3 text-[16px] leading-snug">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-[14px] text-muted">{d.privacyNote}</p>
        </section>
      </div>
    </div>
  );
}
