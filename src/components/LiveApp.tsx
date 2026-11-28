"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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

function PinScreen({ locale, shopName, onSuccess }: { locale: Locale; shopName: string; onSuccess: () => void }) {
  const t = COPY[locale].app;
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await signIn(pin);
    setBusy(false);
    if (result.ok) return onSuccess();
    setPin("");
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
      <form onSubmit={submit} className="w-full max-w-[360px]">
        <AppMark />
        <p className="mt-6 text-[15px] font-semibold text-muted">{shopName}</p>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">{t.pinTitle}</h1>
        <label htmlFor="pin" className="mt-8 block text-[15px] font-semibold">
          {t.pinLabel}
        </label>
        <input
          id="pin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, "").slice(0, 12));
            setError(null);
          }}
          className="mt-2 h-16 w-full rounded-xl border border-line bg-card px-5 text-center text-[28px] font-medium tracking-[0.4em] outline-none focus:border-2 focus:border-primary"
        />
        {error && (
          <p role="alert" className="mt-3 text-[15px] font-medium text-danger">
            {error}
          </p>
        )}
        <button disabled={busy || pin.length < 4} className="press mt-5 h-14 w-full rounded-full bg-primary text-[16px] font-medium text-on-primary disabled:opacity-40">
          {t.pinSubmit}
        </button>
      </form>
    </main>
  );
}
