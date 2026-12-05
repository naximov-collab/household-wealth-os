import { cn, withMinus } from "@/shared/format";

export function Money({
  value,
  size = "md",
  signed = false,
  className,
}: {
  value: number;
  size?: "sm" | "md" | "lg" | "hero";
  /**
   * When true, gains are green and losses red (P&L style).
   * When false (default), ink colour — stock balances stay neutral.
   */
  signed?: boolean;
  className?: string;
}) {
  const positive = value > 0;
  const negative = value < 0;
  const color = signed
    ? positive
      ? "text-[var(--color-positive)]"
      : negative
        ? "text-[var(--color-negative)]"
        : "text-[var(--color-ink)]"
    : "text-[var(--color-ink)]";

  const sizes = {
    sm: "text-sm",
    md: "text-base",
    lg: "text-[length:var(--text-metric)] font-bold leading-none tracking-[-0.03em]",
    hero: "text-[length:var(--text-hero)] font-bold leading-none tracking-[-0.04em] sm:text-[length:var(--text-hero-lg)]",
  };

  const formatted = withMinus(
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
      minimumFractionDigits: size === "hero" || size === "lg" ? 0 : 2,
      maximumFractionDigits: size === "hero" || size === "lg" ? 0 : 2,
    }).format(value),
  );

  const display = signed && value > 0 ? `+${formatted}` : formatted;

  return (
    <span className={cn("tabular", sizes[size], color, className)}>
      {display}
    </span>
  );
}
