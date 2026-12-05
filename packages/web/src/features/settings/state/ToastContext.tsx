import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/shared/format";

type ToastTone = "success" | "error" | "info" | "warn";

type ToastMessage = {
  id: number;
  title: string;
  detail?: string;
  tone: ToastTone;
};

type ToastContextValue = {
  showToast: (opts: {
    title: string;
    detail?: string;
    tone?: ToastTone;
    /** Auto-dismiss ms (default 4500; 0 = stay until closed) */
    durationMs?: number;
  }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (opts: {
      title: string;
      detail?: string;
      tone?: ToastTone;
      durationMs?: number;
    }) => {
      const id = nextId++;
      const tone = opts.tone ?? "info";
      const durationMs = opts.durationMs ?? 4500;
      setToasts((prev) => [
        ...prev.slice(-4),
        { id, title: opts.title, detail: opts.detail, tone },
      ]);
      if (durationMs > 0) {
        window.setTimeout(() => dismiss(id), durationMs);
      }
    },
    [dismiss],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:items-end sm:px-4"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              "pointer-events-auto w-full max-w-sm rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-md motion-toast-in motion-safe-only",
              t.tone === "success" &&
                "border-[var(--color-positive)]/25 bg-[var(--color-wash-positive)]/95 text-[var(--color-ink)]",
              t.tone === "error" &&
                "border-[var(--color-negative)]/25 bg-[var(--color-wash-negative)]/95 text-[var(--color-ink)]",
              t.tone === "warn" &&
                "border-[var(--color-warn)]/30 bg-[var(--color-wash-warn)]/95 text-[var(--color-ink)]",
              t.tone === "info" &&
                "border-[var(--color-line-strong)] bg-[var(--color-surface)]/95 text-[var(--color-ink)]",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug">{t.title}</p>
                {t.detail ? (
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    {t.detail}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="-mr-1 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-xs font-semibold opacity-70 transition-opacity hover:bg-black/[0.04] hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
