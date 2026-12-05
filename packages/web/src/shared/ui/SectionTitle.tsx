import type { ReactNode } from "react";
import { cn } from "@/shared/format";

/** Abrar-style page section heading — accent mark, sentence case, scannable. */
export function SectionTitle({
  title,
  hint,
  action,
  info,
  className,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  /** An <InfoTip> explaining the section; sits after the title */
  info?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-3 flex flex-wrap items-end justify-between gap-3",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className="h-4 w-1 shrink-0 rounded-full bg-[var(--color-accent)]"
            aria-hidden
          />
          <h2 className="flex items-center gap-1.5 text-[length:var(--text-section)] font-semibold tracking-tight text-[var(--color-ink)]">
            <span>{title}</span>
            {info}
          </h2>
        </div>
        {hint ? (
          <p className="mt-0.5 pl-3 text-xs text-[var(--color-muted)]">
            {hint}
          </p>
        ) : null}
      </div>
      {action ? <div className="min-w-0">{action}</div> : null}
    </div>
  );
}
