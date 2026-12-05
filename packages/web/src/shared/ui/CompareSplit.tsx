import { cn } from "@/shared/format";
import { gbp } from "@/shared/format";

/** Dual-series bar (income vs spend, assets vs debts) — Abrar budget style. */
export function CompareSplit({
  leftLabel,
  leftValue,
  rightLabel,
  rightValue,
  leftTone = "positive",
  rightTone = "negative",
  className,
}: {
  leftLabel: string;
  leftValue: number;
  rightLabel: string;
  rightValue: number;
  leftTone?: "positive" | "accent" | "info";
  rightTone?: "negative" | "warn" | "neutral";
  className?: string;
}) {
  const total = Math.abs(leftValue) + Math.abs(rightValue);
  const leftPct = total > 0 ? (Math.abs(leftValue) / total) * 100 : 50;
  const rightPct = 100 - leftPct;

  const leftFill = {
    positive: "bg-[var(--color-positive)]",
    accent: "bg-[var(--color-accent)]",
    info: "bg-[var(--color-info)]",
  }[leftTone];
  const rightFill = {
    negative: "bg-[var(--color-negative)]",
    warn: "bg-[var(--color-warn)]",
    neutral: "bg-[var(--color-muted)]",
  }[rightTone];

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex justify-between gap-3 text-xs">
        <span>
          <span className="font-medium text-[var(--color-ink-secondary)]">
            {leftLabel}
          </span>{" "}
          <span className="tabular font-semibold text-[var(--color-ink)]">
            {gbp(leftValue, 0)}
          </span>
        </span>
        <span className="text-right">
          <span className="font-medium text-[var(--color-ink-secondary)]">
            {rightLabel}
          </span>{" "}
          <span className="tabular font-semibold text-[var(--color-ink)]">
            {gbp(rightValue, 0)}
          </span>
        </span>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
        <div
          className={cn("h-full motion-bar-fill motion-safe-only", leftFill)}
          style={{ width: `${leftPct}%` }}
        />
        <div
          className={cn("h-full", rightFill)}
          style={{ width: `${rightPct}%` }}
        />
      </div>
    </div>
  );
}
