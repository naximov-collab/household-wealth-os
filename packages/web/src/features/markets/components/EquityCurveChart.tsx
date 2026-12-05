import { monthLabel } from "@investment-tracker/core";
import { CHART_COLOR } from "@/shared/chartTokens";
import { formatDate, gbp } from "@/shared/format";
import {
  WealthLineChart,
  type WealthLineKind,
} from "@/shared/WealthLineChart";

interface CurveSeries {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  points: Array<{ date: string; value: number }>;
}

/**
 * Axis label for a date. Within one year "3 Sep" is enough; once the curve
 * spans years the day is noise and the year is what tells 6 Apr from 6 Apr,
 * so those read "Apr 2023".
 */
function dateTick(date: string, spansYears: boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return formatDate(date);
  if (spansYears) return monthLabel(date.slice(0, 7));
  return `${Number(date.slice(8, 10))} ${monthLabel(date.slice(0, 7)).slice(0, 3)}`;
}

function spansYears(dates: string[]): boolean {
  if (dates.length < 2) return false;
  const first = new Date(dates[0]).getTime();
  const last = new Date(dates[dates.length - 1]).getTime();
  return last - first > 366 * 24 * 3600 * 1000;
}

function lastValue(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] != null) return values[i]!;
  return null;
}

/** Portfolio / benchmark paths — Calendar hover, Historic not Actual. */
export function EquityCurveChart({
  series,
  formatValue = (v) => gbp(v, 0),
  formatTick,
}: {
  series: CurveSeries[];
  height?: number;
  formatValue?: (v: number) => string;
  /** Axis labels; defaults to compact pounds. Pass one for share prices in other currencies. */
  formatTick?: (v: number) => string;
}) {
  const dateSet = new Set<string>();
  for (const s of series) for (const p of s.points) dateSet.add(p.date);
  const dates = [...dateSet].sort();
  if (dates.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted)]">
        Not enough history to draw a curve yet.
      </p>
    );
  }

  // The first solid line is the one being judged; every other line (the
  // dashed benchmark or comparison) is a "compare" line. Never "forecast":
  // that kind is for cash projections and its hover value reads "fc …".
  let historicUsed = false;
  const mapped = series.map((s) => {
    const kind: WealthLineKind = !s.dashed && !historicUsed ? "historic" : "compare";
    if (kind === "historic") historicUsed = true;
    const map = new Map(s.points.map((p) => [p.date, p.value]));
    return {
      id: s.id,
      label: s.label,
      kind,
      values: dates.map((d) => map.get(d) ?? null),
    };
  });

  const years = spansYears(dates);
  // A solid line judged against a dashed one: shade the gap green (ahead) or red (behind).
  const compared = mapped.some((s) => s.kind === "historic") && mapped.some((s) => s.kind === "compare");
  const solid = mapped.find((s) => s.kind === "historic");
  const dashed = mapped.find((s) => s.kind === "compare");
  return (
    <div>
    <WealthLineChart
      axis={dates.map((d) => ({
        key: d,
        label: dateTick(d, years),
        hoverLabel: formatDate(d),
      }))}
      series={mapped}
      formatValue={formatValue}
      formatTick={formatTick}
      shadeGap={compared}
      emptyText="Not enough history to draw a curve yet."
      ariaLabel="Value over time"
    />
    {mapped.length > 1 ? (
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-ink-secondary)]" aria-label="Chart key">
        {mapped.map((s) => (
          <li key={s.id} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden className="shrink-0">
              <line
                x1="0"
                y1="3"
                x2="18"
                y2="3"
                stroke={s.kind === "historic" ? CHART_COLOR.actual : CHART_COLOR.compare}
                strokeWidth="2"
                strokeDasharray={s.kind === "historic" ? undefined : "4 3"}
              />
            </svg>
            {s.label}
            {/* Where each line ends: a small line under a much bigger one is hard to read off the axis. */}
            {lastValue(s.values) != null ? (
              <span className="font-semibold tabular text-[var(--color-ink)]">{formatValue(lastValue(s.values)!)}</span>
            ) : null}
          </li>
        ))}
        {compared && solid && dashed ? (
          <li className="flex items-center gap-1.5">
            <svg width="18" height="8" aria-hidden className="shrink-0">
              <rect x="0" y="0" width="9" height="8" fill={CHART_COLOR.gain} fillOpacity={0.35} />
              <rect x="9" y="0" width="9" height="8" fill={CHART_COLOR.loss} fillOpacity={0.3} />
            </svg>
            Green: {solid.label} ahead of {/^[A-Z][a-z ]/.test(dashed.label) ? dashed.label.charAt(0).toLowerCase() + dashed.label.slice(1) : dashed.label}; red: behind
          </li>
        ) : null}
      </ul>
    ) : null}
    </div>
  );
}
