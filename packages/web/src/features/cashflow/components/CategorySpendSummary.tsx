import type { HistoricMonthRow } from "@investment-tracker/core";
import { summariseCategories } from "@/features/cashflow/lib/categorySummary";
import type { CategorySlice } from "@/features/cashflow/lib/categorySummary";
import { cn, gbp, ratioPct } from "@/shared/format";

function shareLabel(share: number): string {
  if (share <= 0) return "0%";
  if (share < 0.005) return "<1%";
  return ratioPct(share * 100, 0);
}

/** Spend is stored as a minus. The row shows the positive pounds that add up to Spent. */
function shownAmount(slice: CategorySlice): number {
  return slice.role === "spend" ? Math.abs(slice.amount) : slice.amount;
}

function SplitBar({
  slices,
  label,
  onSelect,
  tall,
}: {
  slices: CategorySlice[];
  label: string;
  onSelect: (category: string) => void;
  tall?: boolean;
}) {
  const visible = slices.filter((s) => Math.abs(s.amount) > 0);
  if (visible.length === 0) return null;
  return (
    <div
      className={cn(
        "flex w-full gap-1",
        tall ? "h-8 sm:h-10" : "h-3.5",
      )}
      role="list"
      aria-label={label}
    >
      {visible.map((s) => (
        <button
          key={s.category}
          type="button"
          role="listitem"
          title={`${s.category} ${gbp(shownAmount(s), 2)}`}
          aria-label={`${s.category}, ${gbp(shownAmount(s), 2)}, ${shareLabel(s.share)}`}
          onClick={() => onSelect(s.category)}
          className="h-full min-w-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)]/40"
          style={{
            flexGrow: Math.abs(s.amount),
            flexBasis: 0,
            backgroundColor: s.color,
          }}
        />
      ))}
    </div>
  );
}

function CategoryRows({
  slices,
  onSelect,
}: {
  slices: CategorySlice[];
  onSelect: (category: string) => void;
}) {
  return (
    <ul className="mt-3 divide-y divide-[var(--color-line)]">
      {slices.map((s) => (
        <li key={s.category}>
          <button
            type="button"
            onClick={() => onSelect(s.category)}
            className="flex w-full min-w-0 items-center gap-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35"
          >
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold tracking-tight text-[var(--color-ink)]">
                {s.category}
              </span>
              <span className="mt-0.5 block text-xs text-[var(--color-muted)]">
                {s.count} txn{s.count === 1 ? "" : "s"} · {shareLabel(s.share)}
              </span>
            </span>
            <span
              className={cn(
                "shrink-0 text-[15px] font-bold tabular tracking-tight",
                s.role !== "spend" && s.amount > 0
                  ? "text-[var(--color-positive)]"
                  : "text-[var(--color-ink)]",
              )}
            >
              {gbp(shownAmount(s), 2)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function CategorySpendSummary({
  monthRow,
  onSelectCategory,
}: {
  monthRow: HistoricMonthRow;
  onSelectCategory: (category: string) => void;
}) {
  const summary = summariseCategories(
    monthRow.byCategory,
    monthRow.spend,
    monthRow.income,
  );

  return (
    <section aria-label="Spending summary" className="min-w-0">
      <p className="text-[length:var(--text-label)] font-bold uppercase tracking-[0.14em] text-[var(--color-muted)]">
        Spent
      </p>
      <p className="mt-1 text-[length:var(--text-hero)] font-bold leading-none tracking-[-0.04em] text-[var(--color-ink)] tabular sm:text-[length:var(--text-hero-lg)]">
        {gbp(summary.spendTotal, 2)}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="text-[var(--color-muted)]">
          In{" "}
          <strong className="font-bold tabular text-[var(--color-positive)]">
            {gbp(summary.incomeTotal, 2)}
          </strong>
        </span>
        <span className="text-[var(--color-muted)]">
          Net{" "}
          <strong
            className={cn(
              "font-bold tabular",
              monthRow.net >= 0
                ? "text-[var(--color-positive)]"
                : "text-[var(--color-negative)]",
            )}
          >
            {gbp(monthRow.net, 2)}
          </strong>
        </span>
      </p>

      {summary.spend.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--color-muted)]">
          No spending in this month.
        </p>
      ) : (
        <>
          <div className="mt-4">
            <SplitBar
              slices={summary.spend}
              label="Spend by category"
              onSelect={onSelectCategory}
              tall
            />
          </div>
          <CategoryRows slices={summary.spend} onSelect={onSelectCategory} />
        </>
      )}

      {summary.income.length > 0 ? (
        <div className="mt-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--color-muted)]">
            Money in
          </p>
          {summary.income.length > 1 ? (
            <div className="mt-2">
              <SplitBar
                slices={summary.income}
                label="Income by category"
                onSelect={onSelectCategory}
              />
            </div>
          ) : null}
          <CategoryRows slices={summary.income} onSelect={onSelectCategory} />
        </div>
      ) : null}

      {summary.transfer.length > 0 ? (
        <div className="mt-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--color-muted)]">
            Transfers
          </p>
          <CategoryRows slices={summary.transfer} onSelect={onSelectCategory} />
        </div>
      ) : null}
    </section>
  );
}
