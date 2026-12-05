import type { ReactNode } from "react";
import { cn } from "@/shared/format";
import { Card } from "@/shared/ui/Card";
import { Money } from "@/shared/ui/Money";

type MetricTone =
  | "accent"
  | "info"
  | "warn"
  | "positive"
  | "negative"
  | "neutral";

export function IconTile({
  children,
  tone = "accent",
  className,
}: {
  children: ReactNode;
  tone?: MetricTone;
  className?: string;
}) {
  const tones: Record<MetricTone, string> = {
    accent: "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
    info: "bg-[var(--color-info-soft)] text-[var(--color-info)]",
    warn: "bg-[var(--color-warn-soft)] text-[var(--color-warn)]",
    positive: "bg-[var(--color-positive-soft)] text-[var(--color-positive)]",
    negative: "bg-[var(--color-negative-soft)] text-[var(--color-negative)]",
    neutral: "bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]",
  };
  return (
    <span
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] ring-1 ring-black/[0.04]",
        tones[tone],
        className,
      )}
      aria-hidden
    >
      {children}
    </span>
  );
}

const railBg: Record<MetricTone, string> = {
  accent: "bg-[var(--color-accent)]",
  info: "bg-[var(--color-info)]",
  warn: "bg-[var(--color-warn)]",
  positive: "bg-[var(--color-positive)]",
  negative: "bg-[var(--color-negative)]",
  neutral: "bg-[var(--color-ink-secondary)]",
};

/** Opt-in soft wash for emphasis (pass `tone`); default metric cards stay white. */
const washByTone: Record<MetricTone, string> = {
  accent:
    "border-[var(--color-accent)]/20 bg-[var(--color-wash-accent)] shadow-none",
  positive:
    "border-[var(--color-positive)]/20 bg-[var(--color-wash-positive)] shadow-none",
  negative:
    "border-[var(--color-negative)]/20 bg-[var(--color-wash-negative)] shadow-none",
  warn: "border-[var(--color-warn)]/25 bg-[var(--color-wash-warn)] shadow-none",
  info: "border-[var(--color-info)]/20 bg-[var(--color-wash-info)] shadow-none",
  neutral:
    "border-[var(--color-line-strong)] bg-[var(--color-wash-neutral)] shadow-none",
};

const figureClass = {
  hero: "text-pretty text-[length:var(--text-metric-lead)] font-bold leading-none tracking-[-0.035em] sm:text-[length:var(--text-hero)]",
  default:
    "text-pretty text-[length:var(--text-metric)] font-bold leading-tight tracking-[-0.03em]",
  quiet:
    "text-pretty text-[length:var(--text-metric-quiet)] font-semibold leading-tight tracking-[-0.02em]",
} as const;

export function MetricCard({
  label,
  value,
  delta,
  footer,
  icon,
  iconTone = "accent",
  tone,
  weight = "default",
  className,
  info,
}: {
  label: string;
  value: ReactNode;
  delta?: ReactNode;
  footer?: ReactNode;
  icon?: ReactNode;
  iconTone?: MetricTone;
  /** Soft card wash for emphasis; omit for a plain white card */
  tone?: MetricTone;
  /** Hero leads the page; quiet recedes beside it. */
  weight?: "hero" | "default" | "quiet";
  className?: string;
  /** An <InfoTip> explaining the figure; sits after the label */
  info?: ReactNode;
}) {
  const figure = figureClass[weight];
  return (
    <Card
      className={cn(
        "relative flex flex-col overflow-hidden",
        weight === "hero" ? "gap-2.5" : "gap-2",
        tone ? washByTone[tone] : null,
        className,
      )}
    >
      {weight !== "quiet" ? (
        <span
          className={cn(
            "absolute top-3 bottom-3 left-0 w-1 rounded-full",
            railBg[iconTone],
          )}
          aria-hidden
        />
      ) : null}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="flex items-start gap-1 text-[length:var(--text-label)] font-bold uppercase leading-snug tracking-[0.06em] text-[var(--color-muted)]">
            <span className="min-w-0 text-pretty">{label}</span>
            {info}
          </p>
          <div className="mt-1 min-w-0 motion-metric-in motion-safe-only">
            {typeof value === "number" ? (
              <Money value={value} size="lg" className={figure} />
            ) : typeof value === "string" ? (
              <p className={figure}>{value}</p>
            ) : (
              <div className="min-w-0">{value}</div>
            )}
          </div>
        </div>
        {icon && weight !== "quiet" ? (
          <IconTile tone={iconTone}>{icon}</IconTile>
        ) : null}
      </div>
      {delta || footer ? (
        <div className="flex flex-wrap items-center gap-2">
          {delta}
          {footer ? (
            <span className="text-pretty text-xs leading-snug text-[var(--color-muted)]">
              {footer}
            </span>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

/** Responsive metric row: 1 col on phones, 2 on ≥sm, `cols` on ≥lg. */
export function MetricStrip({
  children,
  className,
  cols = 4,
}: {
  children: ReactNode;
  className?: string;
  cols?: 2 | 3 | 4 | 5;
}) {
  const wide = {
    2: "lg:grid-cols-2",
    3: "lg:grid-cols-3",
    4: "lg:grid-cols-4",
    5: "lg:grid-cols-3 xl:grid-cols-5",
  }[cols];
  return (
    <div
      className={cn(
        "grid gap-[var(--space-card-gap)] sm:grid-cols-2 motion-stagger motion-safe-only",
        wide,
        className,
      )}
    >
      {children}
    </div>
  );
}
