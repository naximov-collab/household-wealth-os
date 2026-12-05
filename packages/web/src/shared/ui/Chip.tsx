import type { ReactNode } from "react";
import { cn } from "@/shared/format";

export function Chip({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "positive" | "negative" | "warn" | "accent";
  className?: string;
}) {
  const tones = {
    neutral: "bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]",
    positive: "bg-[var(--color-positive-soft)] text-[var(--color-positive)]",
    negative: "bg-[var(--color-negative-soft)] text-[var(--color-negative)]",
    warn: "bg-[var(--color-warn-soft)] text-[var(--color-warn)]",
    accent: "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatDelta({
  value,
  label,
  format = "number",
}: {
  /** Positive = good (green), negative = bad (red). Pass signed number. */
  value: number;
  /** Override displayed text entirely */
  label?: string;
  format?: "percent" | "currency" | "number";
}) {
  const positive = value > 0;
  const negative = value < 0;
  const tone = positive ? "positive" : negative ? "negative" : "neutral";

  let text: string;
  if (label != null) {
    text = label;
  } else if (format === "percent") {
    text = `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
  } else if (format === "currency") {
    text = new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
      signDisplay: "exceptZero",
      maximumFractionDigits: 0,
    }).format(value);
  } else {
    text = `${value > 0 ? "+" : ""}${value}`;
  }

  return (
    <Chip tone={tone} className="gap-1 tabular-nums">
      <span aria-hidden>{positive ? "↑" : negative ? "↓" : "·"}</span>
      {text}
    </Chip>
  );
}
