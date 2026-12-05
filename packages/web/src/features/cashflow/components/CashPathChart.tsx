import { monthLabel } from "@investment-tracker/core";
import {
  WealthLineChart,
  type WealthLineKind,
} from "@/shared/WealthLineChart";

function formatMonth(month: string): string {
  if (/^\d{4}-\d{2}/.test(month)) return monthLabel(month.slice(0, 7));
  // Retirement passes ages, not months: read "Age 67", not a bare "67".
  if (/^\d{1,3}$/.test(month)) return `Age ${month}`;
  return month;
}

function tickOf(month: string): string {
  if (/^\d{4}-\d{2}/.test(month)) {
    return monthLabel(month.slice(0, 7)).slice(0, 3);
  }
  return month;
}

/** Cash / plan paths — Calendar ribbon + on-line hover. */
export function CashPathChart({
  series,
}: {
  series: Array<{
    id: string;
    label: string;
    color: string;
    dashed?: boolean;
    points: { month: string; balance: number }[];
  }>;
  height?: number;
}) {
  const axisSrc = series.reduce(
    (best, s) => (s.points.length > best.length ? s.points : best),
    series[0]?.points ?? [],
  );
  if (axisSrc.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted)]">
        No forecast yet. Add regular income or spending to draw one.
      </p>
    );
  }

  let historicUsed = false;
  let forecastUsed = false;
  const mapped = series.map((s) => {
    let kind: WealthLineKind;
    if (s.dashed) {
      kind = forecastUsed ? "compare" : "forecast";
      forecastUsed = true;
    } else {
      kind = historicUsed ? "compare" : "historic";
      historicUsed = true;
    }
    const byMonth = new Map(s.points.map((p) => [p.month, p.balance]));
    return {
      id: s.id,
      label: s.label,
      kind,
      values: axisSrc.map((p) => byMonth.get(p.month) ?? null),
    };
  });

  return (
    <WealthLineChart
      axis={axisSrc.map((p) => ({
        key: p.month,
        label: tickOf(p.month),
        hoverLabel: formatMonth(p.month),
      }))}
      series={mapped}
      includeZero
      emptyText="No forecast yet. Add regular income or spending to draw one."
      ariaLabel="Cash path"
    />
  );
}
