import type { ReactNode } from "react";
import { cn } from "@/shared/format";

export function PageHeader({
  title,
  subtitle,
  actions,
  meta,
  className,
}: {
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("ui-pagehead mb-[var(--space-section)]", className)}>
      <div className="ui-pagehead-title">
        <h1 className="text-pretty text-[length:var(--text-page)] font-bold leading-tight tracking-[-0.03em] text-[var(--color-ink)] sm:text-[length:var(--text-page-lg)] sm:leading-none">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 max-w-2xl text-pretty text-sm leading-snug text-[var(--color-muted)]">
            {subtitle}
          </p>
        ) : null}
      </div>
      {meta ? <div className="ui-pagehead-meta">{meta}</div> : null}
      {actions ? (
        <div className="ui-pagehead-actions flex flex-wrap items-center gap-2 sm:justify-end">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
