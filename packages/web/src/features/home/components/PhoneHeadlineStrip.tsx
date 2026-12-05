import { cn, gbp } from "@/shared/format";

/**
 * Four headline figures on the phone, above Needs you.
 * Whole pounds, same rounding as the cards further down the page.
 */
export function PhoneHeadlineStrip({
  netWorth,
  assets,
  liabilities,
  monthlyNet,
}: {
  netWorth: number;
  assets: number;
  liabilities: number;
  monthlyNet: number;
}) {
  const support: { label: string; value: number; signed?: boolean }[] = [
    { label: "Assets", value: assets },
    { label: "Liabilities", value: liabilities },
    { label: "Monthly net", value: monthlyNet, signed: true },
  ];

  return (
    <section
      aria-label="Headline numbers"
      className="mb-[var(--space-section)] grid grid-cols-2 gap-2 md:hidden"
    >
      <div className="col-span-2 min-w-0 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2.5">
        <p className="text-[length:var(--text-label)] font-bold uppercase leading-snug tracking-[0.06em] text-[var(--color-muted)]">
          Net worth
        </p>
        <p className="mt-1 text-pretty text-[length:var(--text-metric-lead)] font-bold leading-none tracking-[-0.035em] tabular text-[var(--color-ink)]">
          {figureText(netWorth)}
        </p>
      </div>
      {support.map((cell) => (
        <div
          key={cell.label}
          className={cn(
            "min-w-0 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2.5",
            cell.signed ? "col-span-2" : null,
          )}
        >
          <p className="text-[length:var(--text-label)] font-bold uppercase leading-snug tracking-[0.06em] text-[var(--color-muted)]">
            {cell.label}
          </p>
          <p
            className={cn(
              "mt-1 text-pretty text-[length:var(--text-metric-quiet)] font-semibold leading-none tracking-tight tabular",
              figureTone(cell.value, cell.signed),
            )}
          >
            {figureText(cell.value, cell.signed)}
          </p>
        </div>
      ))}
    </section>
  );
}

function figureText(value: number, signed?: boolean): string {
  const text = gbp(value, 0);
  return signed && value > 0 ? `+${text}` : text;
}

function figureTone(value: number, signed?: boolean): string {
  if (!signed) return "text-[var(--color-ink)]";
  if (value > 0) return "text-[var(--color-positive)]";
  if (value < 0) return "text-[var(--color-negative)]";
  return "text-[var(--color-ink)]";
}
