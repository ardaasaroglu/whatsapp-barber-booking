"use client";

import { cx, type Toast } from "./shared";

export function ToastView({ toast, leaving }: { toast: Toast | null; leaving: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-20 flex justify-center px-4" aria-live="polite">
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={cx(
            "pointer-events-auto flex min-h-12 w-full max-w-[440px] items-center gap-2 rounded-lg py-1.5 pr-1.5 pl-4 shadow-[0_4px_8px_3px_rgb(0_0_0/0.15),0_1px_3px_rgb(0_0_0/0.3)]",
            leaving ? "animate-toast-out" : "animate-toast-in",
            toast.tone === "error" ? "bg-danger text-on-danger" : "bg-ink-soft text-white",
          )}
        >
          <p className="flex-1 py-1.5 text-[14px] leading-snug">{toast.text}</p>
          {toast.action &&
            (toast.action.href ? (
              <a href={toast.action.href} target="_blank" rel="noopener noreferrer" className="tap inline-flex h-11 shrink-0 items-center rounded-full px-3 text-[14px] font-medium text-[#a8c7fa]">
                {toast.action.label}
              </a>
            ) : (
              <button onClick={toast.action.onClick} className="tap inline-flex h-11 shrink-0 items-center rounded-full px-3 text-[14px] font-medium text-[#a8c7fa]">
                {toast.action.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
