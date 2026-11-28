import type { ReactNode } from "react";

export function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[400px] rounded-[48px] bg-ink p-[10px] shadow-phone">
      <div className="relative h-[min(780px,calc(100dvh-150px))] min-h-[600px] overflow-hidden rounded-[38px] bg-paper">{children}</div>
    </div>
  );
}
