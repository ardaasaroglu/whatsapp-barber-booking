"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { COPY } from "@/core/copy";
import type { Locale } from "@/core/types";
import { createHttpApi, signIn } from "@/lib/api-client";
import { AppMark } from "./AppMark";
import { BarberApp } from "./BarberApp";

/** The installed PWA: the barber app against the real API, with a one-time PIN screen. */
export function LiveApp({ shopName, locale }: { shopName: string; locale: Locale }) {
  const api = useMemo(() => createHttpApi(), []);
  const [locked, setLocked] = useState(false);
  const [session, setSession] = useState(0);
  const requireAuth = useCallback(() => setLocked(true), []);
  const unlocked = useCallback(() => {
    setLocked(false);
    setSession((s) => s + 1);
  }, []);

  // Let the whole page follow the phone's dark mode, not only the app's box.
  useEffect(() => {
    document.documentElement.classList.add("barber-root");
    return () => document.documentElement.classList.remove("barber-root");
  }, []);

  // Production only: the service worker lets the installed app open without internet.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  if (locked) return <PinScreen locale={locale} shopName={shopName} onSuccess={unlocked} />;
  return (
    <div className="h-dvh">
      <BarberApp key={session} api={api} locale={locale} shopName={shopName} onAuthRequired={requireAuth} offlineCacheKey="barber-schedule" />
    </div>
  );
}

/** A wrong PIN shakes the field, like an iPhone passcode: the error is felt, not only read. */
function shake(el: HTMLElement | null) {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-10px)" },
      { transform: "translateX(8px)" },
      { transform: "translateX(-5px)" },
      { transform: "translateX(3px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 360, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
  );
}

function PinScreen({ locale, shopName, onSuccess }: { locale: Locale; shopName: string; onSuccess: () => void }) {
  const t = COPY[locale].app;
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await signIn(pin);
    setBusy(false);
    if (result.ok) return onSuccess();
    setPin("");
    shake(inputRef.current);
    setError(
      result.code === "LOCKED"
        ? t.pinLocked
        : result.code === "NOT_CONFIGURED"
          ? t.pinNotConfigured
          : result.code === "NETWORK"
            ? t.errors.NETWORK
            : result.code === "SERVER"
              ? t.errors.SERVER
              : t.pinWrong,
    );
  };

  return (
    <main className="barber-theme flex min-h-dvh items-center justify-center bg-paper px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink">
      <form onSubmit={submit} className="flex w-full max-w-[340px] flex-col items-center pb-10 text-center">
        <AppMark size={80} className="drop-shadow-[0_10px_24px_rgb(11_87_208/0.28)]" />
        <h1 className="mt-6 text-[26px] font-semibold tracking-[-0.02em] text-balance">{shopName}</h1>
        <p className="mt-1.5 text-[16px] text-muted">{t.pinHint}</p>
        <label htmlFor="pin" className="sr-only">
          {t.pinLabel}
        </label>
        <input
          ref={inputRef}
          id="pin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          placeholder={t.pinLabel}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, "").slice(0, 12));
            setError(null);
          }}
          className="mt-9 h-16 w-full rounded-2xl bg-fill px-5 text-center text-[28px] font-medium tracking-[0.4em] placeholder:text-[17px] placeholder:font-normal placeholder:tracking-normal placeholder:text-muted"
        />
        {error && (
          <p role="alert" className="mt-3 text-[15px] font-medium text-danger">
            {error}
          </p>
        )}
        <button
          disabled={busy || pin.length < 4}
          className="tap mt-4 h-14 w-full rounded-full bg-primary text-[16px] font-semibold text-on-primary [--tap-scale:0.98] disabled:bg-fill disabled:text-muted"
        >
          {t.pinSubmit}
        </button>
        <p className="mt-6 text-[13px] text-muted">{t.pinStays}</p>
      </form>
    </main>
  );
}
