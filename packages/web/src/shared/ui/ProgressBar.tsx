import { cn } from "@/shared/format";

export function ProgressBar({
  value,
  max = 100,
  tone = "accent",
  className,
  label,
}: {
  value: number;
  max?: number;
  tone?: "accent" | "positive" | "warn" | "negative" | "neutral";
  className?: string;
  label?: string;
}) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  const fills = {
    accent: "bg-[var(--color-accent)]",
    positive: "bg-[var(--color-positive)]",
    warn: "bg-[var(--color-warn)]",
    negative: "bg-[var(--color-negative)]",
    neutral: "bg-[var(--color-muted)]",
  };

  return (
    <div className={cn("w-full", className)}>
      {label ? (
        <div className="mb-1.5 flex justify-between text-xs text-[var(--color-muted)]">
          <span>{label}</span>
          <span className="tabular-nums">{Math.round(pct)}%</span>
        </div>
      ) : null}
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={cn(
            "h-full rounded-full motion-bar-fill motion-safe-only transition-[width] duration-300",
            fills[tone],
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
