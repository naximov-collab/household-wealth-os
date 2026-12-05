import type { ReactNode } from "react";
import { cn } from "@/shared/format";

export function Card({
  children,
  className,
  padding = true,
}: {
  children: ReactNode;
  className?: string;
  padding?: boolean;
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] motion-card-hover motion-safe-only",
        // Match Portfolio dense cards: tighter than the old p-4/sm:p-5 shell.
        padding && "px-3.5 py-3 sm:px-4 sm:py-3.5",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  meta,
  action,
  icon,
  info,
}: {
  title: string;
  meta?: string;
  action?: ReactNode;
  icon?: ReactNode;
  /** An <InfoTip> explaining the section; sits after the title */
  info?: ReactNode;
}) {
  return (
    // Wraps: an action that cannot sit beside the title (e.g. a segmented
    // toggle at 390px) drops to its own full-width line instead of pushing
    // the card wider than the screen.
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
      <div className="flex min-w-0 items-start gap-2.5">
        {icon ? <div className="shrink-0">{icon}</div> : null}
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-[length:var(--text-section)] font-semibold tracking-tight text-[var(--color-ink)]">
            <span className="min-w-0">{title}</span>
            {info}
          </h2>
          {meta ? (
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">{meta}</p>
          ) : null}
        </div>
      </div>
      {action ? (
        <div className="flex min-w-0 max-w-full grow justify-end sm:grow-0 sm:shrink-0">
          {action}
        </div>
      ) : null}
    </div>
  );
}
