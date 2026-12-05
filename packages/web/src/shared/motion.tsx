import type { CSSProperties, ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { cn } from "@/shared/format";

/** Re-mount children on route change for page enter animations. */
export function PageEnter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className={cn("motion-page-enter motion-safe-only", className)}>
      {children}
    </div>
  );
}

export function Stagger({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("motion-stagger motion-safe-only", className)}>
      {children}
    </div>
  );
}

function Bone({
  className,
  delayMs = 0,
}: {
  className?: string;
  delayMs?: number;
}) {
  return (
    <div
      className={cn(
        "rounded-full motion-shimmer motion-safe-only",
        className,
      )}
      style={{ animationDelay: delayMs ? `${delayMs}ms` : undefined }}
    />
  );
}

/** Content-area skeleton — chrome (nav / header) stays clickable. */
export function PageLoader({
  label = "Loading",
}: {
  label?: string;
  /** Accepted for existing call sites; the look is unified. */
  variant?: "dots" | "orbit" | "drive";
}) {
  return (
    <div
      className="relative motion-fade-in motion-safe-only"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="relative mb-5 h-[2px] overflow-hidden rounded-full bg-[var(--color-line)]">
        <div
          className="motion-sweep-comet motion-safe-only absolute inset-y-0 w-[38%] rounded-full bg-gradient-to-r from-transparent via-[var(--color-accent)] to-transparent"
          aria-hidden
        />
      </div>
      <div className="mb-5 flex items-center gap-2">
        <span className="relative flex h-1.5 w-1.5" aria-hidden>
          <span
            className="absolute inline-flex h-full w-full rounded-full bg-[var(--color-accent)] opacity-70 motion-safe-only"
            style={{ animation: "bu-pulse-soft 1.3s ease-in-out infinite" }}
          />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]" />
        </span>
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--color-muted)]">
          {label}
        </span>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-3 shadow-[var(--shadow-sm)]"
          >
            <Bone className="mb-2.5 h-2 w-14" delayMs={i * 60} />
            <Bone className="h-6 w-[4.5rem] rounded-md" delayMs={i * 60 + 40} />
          </div>
        ))}
      </div>
      <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-3 shadow-[var(--shadow-sm)]">
        <Bone className="mb-3 h-2.5 w-36" />
        <div className="space-y-2.5">
          {[0, 1, 2, 4, 3].map((i) => (
            <Bone
              key={i}
              className="h-8 w-full rounded-[var(--radius-md)]"
              delayMs={i * 70}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

type TaskStatus = "running" | "completed" | "failed" | "pending";

/** Live task row — Beautiful UI “Task Rows” pattern. */
export function TaskRow({
  title,
  meta,
  status = "pending",
  progress,
  action,
  className,
  style,
}: {
  title: string;
  meta?: string;
  status?: TaskStatus;
  /** 0–100 when running */
  progress?: number;
  action?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const statusUi: Record<
    TaskStatus,
    { label: string; tone: string; icon: ReactNode }
  > = {
    running: {
      label: "Running",
      tone: "text-[var(--color-info)] bg-[var(--color-info-soft)]",
      icon: (
        <span
          className="inline-block h-3 w-3 rounded-full border-2 border-[var(--color-info)] border-t-transparent motion-safe-only"
          style={{ animation: "bu-status-spin 0.7s linear infinite" }}
        />
      ),
    },
    completed: {
      label: "Completed",
      tone: "text-[var(--color-positive)] bg-[var(--color-positive-soft)]",
      icon: (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M5 13l4 4L19 7"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    failed: {
      label: "Failed",
      tone: "text-[var(--color-negative)] bg-[var(--color-negative-soft)]",
      icon: (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M6 6l12 12M18 6 6 18"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      ),
    },
    pending: {
      label: "Pending",
      tone: "text-[var(--color-muted)] bg-[var(--color-surface-muted)]",
      icon: (
        <span className="inline-block h-2 w-2 rounded-full bg-[var(--color-muted)]" />
      ),
    },
  };

  const s = statusUi[status];

  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3.5 py-3 shadow-[var(--shadow-sm)]",
        className,
      )}
      style={style}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-start gap-2.5">
          <span
            className={cn(
              "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
              s.tone,
            )}
          >
            {s.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              {title}
            </p>
            {meta ? (
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">{meta}</p>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
              s.tone,
            )}
          >
            {s.label}
          </span>
          {action}
        </div>
      </div>
      {status === "running" && progress != null ? (
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
          <div
            className="h-full rounded-full bg-[var(--color-info)] transition-[width] duration-500 ease-out"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
