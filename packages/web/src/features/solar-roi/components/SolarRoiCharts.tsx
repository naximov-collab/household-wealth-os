import type { SolarRoiMonthResult } from "@investment-tracker/core";
import { monthLabel } from "@investment-tracker/core";
import { WealthLineChart } from "@/shared/WealthLineChart";

function hoverMonth(month: string): string {
  if (/^\d{4}-\d{2}/.test(month)) return monthLabel(month.slice(0, 7));
  return month;
}

function tickMonth(month: string): string {
  if (/^\d{4}-\d{2}/.test(month)) return monthLabel(month.slice(0, 7)).slice(0, 3);
  return month;
}

/** Historic net vs inflated baseline. */
export function ActualVsBaselineChart({
  months,
}: {
  months: SolarRoiMonthResult[];
  height?: number;
}) {
  const rows = months.filter(
    (m) => m.phase === "post_install" && m.baselineInflated != null,
  );
  if (!rows.length) {
    return (
      <p className="text-sm text-[var(--color-muted)]">
        No full months since the install to compare yet.
      </p>
    );
  }

  return (
    <WealthLineChart
      axis={rows.map((r) => ({
        key: r.month,
        label: tickMonth(r.month),
        hoverLabel: hoverMonth(r.month),
      }))}
      series={[
        {
          id: "historic",
          label: "Actual bill",
          kind: "historic",
          values: rows.map((r) => r.actualNet),
        },
        {
          id: "base",
          label: "Without solar",
          kind: "forecast",
          values: rows.map((r) => r.baselineInflated ?? null),
        },
      ]}
      includeZero
      emptyText="No full months since the install to compare yet."
      ariaLabel="Actual bill against the bill without solar"
    />
  );
}

/** Cumulative savings vs capex. */
export function CumulativePaybackChart({
  months,
  capexGbp,
}: {
  months: SolarRoiMonthResult[];
  capexGbp: number;
  height?: number;
}) {
  const rows = months.filter((m) => m.cumulativeSaving != null);
  if (!rows.length) {
    return (
      <p className="text-sm text-[var(--color-muted)]">
        Nothing saved yet. Add a full month since the install to start the
        count.
      </p>
    );
  }

  return (
    <WealthLineChart
      axis={rows.map((r) => ({
        key: r.month,
        label: tickMonth(r.month),
        hoverLabel: hoverMonth(r.month),
      }))}
      series={[
        {
          id: "saved",
          label: "Saved so far",
          kind: "historic",
          values: rows.map((r) => r.cumulativeSaving as number),
        },
        {
          id: "capex",
          label: "Install cost",
          kind: "compare",
          values: rows.map(() => capexGbp),
        },
      ]}
      includeZero
      emptyText="Nothing saved yet."
      ariaLabel="Savings so far against the install cost"
    />
  );
}
