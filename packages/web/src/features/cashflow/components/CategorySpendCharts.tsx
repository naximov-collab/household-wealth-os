import { useMemo, useState } from "react";
import {
  categorySpendDelta,
  categorySpendOverTime,
  monthLabel,
  type HistoricMonthRow,
} from "@investment-tracker/core";
import { ChartReadout, useChartHover } from "@/shared/chartHover";
import {
  compactGbp,
  evenXs,
  smoothLine,
} from "@/features/cashflow/lib/liveChartGeom";
import {
  CHART_COLOR,
  CHART_SERIES,
  CHART_STROKE,
  CHART_TYPE,
} from "@/shared/chartTokens";
import { gbp } from "@/shared/format";
import { useMeasuredWidth } from "@/shared/useMeasuredWidth";
import { Card, CardHeader } from "@/shared/ui";

const PAD = { l: 38, r: 10, t: 8, b: 22 };
const FALLBACK_W = 640;
const PLOT_H = 168;

function monthShort(ym: string): string {
  return monthLabel(ym).replace(/\s+\d{4}$/, "").slice(0, 3);
}

/**
 * Category spend across the year — stacked area trend + stacked month mix.
 * Legend chips focus a category in the browse panel below.
 */
export function CategorySpendCharts({
  months,
  activeMonth,
  focusCategory,
  onSelectCategory,
  onSelectMonth,
}: {
  months: HistoricMonthRow[];
  activeMonth: string | null;
  focusCategory: string | null;
  onSelectCategory: (category: string) => void;
  onSelectMonth: (month: string) => void;
}) {
  const series = useMemo(
    () =>
      categorySpendOverTime(months, {
        topN: 5,
        include: focusCategory,
      }),
    [months, focusCategory],
  );

  const [plotRef, W] = useMeasuredWidth(FALLBACK_W);
  const n = series.months.length;
  const innerW = Math.max(W - PAD.l - PAD.r, 40);
  const xs = useMemo(() => evenXs(Math.max(n, 1), PAD.l, innerW), [n, innerW]);
  /**
   * Stacked: band k runs from the sum of bands 0..k-1 up to the sum of 0..k.
   * Categories arrive ranked by year total, so the biggest sits on the floor
   * and the top edge is the month's total across these categories.
   */
  const stackTops = useMemo(() => {
    const tops: number[][] = [];
    let run = new Array<number>(n).fill(0);
    for (const row of series.values) {
      run = run.map((acc, i) => acc + Math.max(row[i] ?? 0, 0));
      tops.push(run);
    }
    return tops;
  }, [series.values, n]);
  const totals = stackTops[stackTops.length - 1] ?? [];
  const y0 = 0;
  const y1 = Math.max(Math.max(...totals, 0) * 1.08, 100);
  const H = PAD.t + PLOT_H + PAD.b;
  const yAt = (v: number) =>
    PAD.t + (1 - (v - y0) / (y1 - y0 || 1)) * PLOT_H;

  const {
    hoverIndex,
    hairX,
    onPointerMove,
    onPointerLeave,
    onPointerCancel,
  } = useChartHover(xs);
  const live = hoverIndex != null;
  const active =
    hoverIndex ??
    (activeMonth ? series.months.indexOf(activeMonth) : Math.max(n - 1, 0));
  const tipMonth = series.months[active] ?? null;

  const delta =
    focusCategory && activeMonth
      ? categorySpendDelta(series, focusCategory, activeMonth)
      : null;

  if (n < 2 || series.categories.length === 0) return null;

  const focusIdx = focusCategory
    ? series.categories.findIndex(
        (c) => c.toLowerCase() === focusCategory.toLowerCase(),
      )
    : -1;

  const readoutRows = [
    ...series.categories.map((cat, ci) => ({
      label: cat,
      color: CHART_SERIES[ci % CHART_SERIES.length],
      value: gbp(series.values[ci][active] ?? 0, 0),
    })),
    {
      label: "Total",
      color: CHART_COLOR.tick,
      value: gbp(totals[active] ?? 0, 0),
    },
  ];

  return (
    <Card className="mb-5">
      <CardHeader
        title="Spending by category over time"
        meta={
          focusCategory
            ? `${focusCategory} highlighted · top categories this year`
            : "Top categories this year · tap a name to focus"
        }
      />

      {delta && focusCategory ? (
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          <span className="font-semibold text-[var(--color-ink)]">
            {focusCategory}
          </span>
          {" · "}
          {gbp(delta.current, 0)}
          {activeMonth ? ` in ${monthLabel(activeMonth)}` : null}
          {activeMonth && series.months.indexOf(activeMonth) > 0 ? (
            <>
              {" · "}
              <span
                className={
                  delta.delta > 0
                    ? "text-[var(--color-negative)]"
                    : delta.delta < 0
                      ? "text-[var(--color-positive)]"
                      : undefined
                }
              >
                {delta.delta > 0 ? "+" : ""}
                {gbp(delta.delta, 0)} vs prior month
              </span>
            </>
          ) : null}
        </p>
      ) : null}

      <ChartReadout
        title={tipMonth ? monthLabel(tipMonth) : "—"}
        rows={readoutRows}
        live={live}
        labels
      />

      <div ref={plotRef} className="w-full">
        <svg
          width="100%"
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Category spend over months"
          onPointerMove={(e) => onPointerMove(e, W)}
          onPointerLeave={onPointerLeave}
          onPointerCancel={onPointerCancel}
          className="touch-pan-y"
        >
          {[0, 0.5, 1].map((t) => {
            const v = y0 + (y1 - y0) * t;
            const y = yAt(v);
            return (
              <g key={t}>
                <line
                  x1={PAD.l}
                  x2={W - PAD.r}
                  y1={y}
                  y2={y}
                  stroke={
                    Math.abs(v) < 1 ? CHART_COLOR.gridZero : CHART_COLOR.grid
                  }
                  strokeWidth={CHART_STROKE.grid}
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill={CHART_COLOR.tick}
                  fontSize={CHART_TYPE.tick}
                >
                  {compactGbp(v)}
                </text>
              </g>
            );
          })}

          {/* Straight segments: a smoothed top can dip under the band below
              it between months, which would make the stack lie. */}
          {series.categories.map((cat, ci) => {
            const color = CHART_SERIES[ci % CHART_SERIES.length];
            const focused = focusIdx < 0 || ci === focusIdx;
            const top = stackTops[ci];
            const bottom = ci === 0 ? null : stackTops[ci - 1];
            const topPts = top.map((v, i) => ({ x: xs[i], y: yAt(v) }));
            const botPts = (bottom ?? top.map(() => 0))
              .map((v, i) => ({ x: xs[i], y: yAt(v) }))
              .reverse();
            const area =
              smoothLine(topPts, 0) +
              botPts.map((p) => ` L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("") +
              " Z";
            return (
              <g key={cat}>
                <path
                  d={area}
                  fill={color}
                  fillOpacity={focused ? 0.82 : 0.14}
                  stroke={CHART_COLOR.sheen}
                  strokeWidth={1}
                  strokeLinejoin="round"
                />
                {focusIdx === ci ? (
                  <path
                    d={smoothLine(topPts, 0)}
                    fill="none"
                    stroke={color}
                    strokeWidth={CHART_STROKE.actual + 0.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : null}
              </g>
            );
          })}

          {live && hoverIndex != null
            ? series.categories.map((cat, ci) => {
                const v = series.values[ci][hoverIndex] ?? 0;
                if (v <= 0) return null;
                const mid =
                  (stackTops[ci][hoverIndex] -
                    (ci === 0 ? 0 : stackTops[ci - 1][hoverIndex])) /
                    2 +
                  (ci === 0 ? 0 : stackTops[ci - 1][hoverIndex]);
                return (
                  <circle
                    key={cat}
                    cx={xs[hoverIndex]}
                    cy={yAt(mid)}
                    r={2.6}
                    fill={CHART_COLOR.sheen}
                    stroke={CHART_SERIES[ci % CHART_SERIES.length]}
                    strokeWidth={CHART_STROKE.marker}
                  />
                );
              })
            : null}

          {series.months.map((ym, i) => (
            <g key={ym}>
              <text
                x={xs[i]}
                y={H - 6}
                textAnchor="middle"
                fill={CHART_COLOR.tick}
                fontSize={CHART_TYPE.tick}
                fontWeight={ym === activeMonth ? 600 : 400}
              >
                {monthShort(ym)}
              </text>
              <rect
                x={xs[i] - innerW / n / 2}
                y={PAD.t}
                width={Math.max(innerW / n, 14)}
                height={PLOT_H}
                fill="transparent"
                className="cursor-pointer"
                onClick={() => onSelectMonth(ym)}
              />
            </g>
          ))}

          {live && hairX != null ? (
            <line
              x1={hairX}
              x2={hairX}
              y1={PAD.t}
              y2={PAD.t + PLOT_H}
              stroke={CHART_COLOR.hair}
              strokeWidth={CHART_STROKE.crosshair}
            />
          ) : null}
        </svg>
      </div>

      <ul className="mt-2 flex flex-wrap gap-2">
        {series.categories.map((cat, ci) => {
          const color = CHART_SERIES[ci % CHART_SERIES.length];
          const on =
            focusCategory != null &&
            cat.toLowerCase() === focusCategory.toLowerCase();
          return (
            <li key={cat}>
              <button
                type="button"
                onClick={() => onSelectCategory(cat)}
                aria-pressed={on}
                aria-label={`Focus ${cat}`}
                className={
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors " +
                  (on
                    ? "border-[var(--color-accent)] bg-[var(--color-wash-accent)] text-[var(--color-ink)]"
                    : "border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:border-[var(--color-accent)]/40 hover:text-[var(--color-ink)]")
                }
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: color }}
                />
                {cat}
              </button>
            </li>
          );
        })}
      </ul>

      <MonthMixBars
        months={series.months}
        categories={series.categories}
        values={series.values}
        activeMonth={activeMonth}
        onSelectMonth={onSelectMonth}
      />
    </Card>
  );
}

function MonthMixBars({
  months,
  categories,
  values,
  activeMonth,
  onSelectMonth,
}: {
  months: string[];
  categories: string[];
  values: number[][];
  activeMonth: string | null;
  onSelectMonth: (month: string) => void;
}) {
  const [hover, setHover] = useState<{ mi: number; ci: number } | null>(null);

  return (
    <div className="mt-5 border-t border-[var(--color-line)] pt-4">
      <p className="mb-2 text-[12px] font-semibold text-[var(--color-ink)]">
        Mix each month
      </p>
      <div className="flex items-end gap-1.5 sm:gap-2">
        {months.map((ym, mi) => {
          const total = values.reduce((s, row) => s + (row[mi] ?? 0), 0) || 1;
          const on = ym === activeMonth;
          return (
            <button
              key={ym}
              type="button"
              onClick={() => onSelectMonth(ym)}
              aria-pressed={on}
              aria-label={`Open ${monthLabel(ym)}`}
              className={
                "group flex min-w-0 flex-1 flex-col items-stretch gap-1 " +
                (on ? "opacity-100" : "opacity-80 hover:opacity-100")
              }
            >
              <div
                className={
                  "flex h-16 flex-col-reverse overflow-hidden rounded-md ring-1 " +
                  (on ? "ring-[var(--color-accent)]" : "ring-black/[0.06]")
                }
              >
                {categories.map((cat, ci) => {
                  const v = values[ci][mi] ?? 0;
                  if (v <= 0) return null;
                  const pct = (v / total) * 100;
                  return (
                    <div
                      key={cat}
                      style={{
                        height: `${Math.max(pct, 2)}%`,
                        background: CHART_SERIES[ci % CHART_SERIES.length],
                        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7)",
                        opacity:
                          hover && hover.mi === mi && hover.ci !== ci
                            ? 0.35
                            : 1,
                      }}
                      onPointerEnter={() => setHover({ mi, ci })}
                      onPointerLeave={() => setHover(null)}
                      title={`${cat}: ${gbp(v, 0)}`}
                    />
                  );
                })}
              </div>
              <span
                className={
                  "text-center text-[10px] tabular " +
                  (on
                    ? "font-semibold text-[var(--color-ink)]"
                    : "text-[var(--color-muted)]")
                }
              >
                {monthShort(ym)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 min-h-[1rem] text-[11px] text-[var(--color-muted)]">
        {hover ? (
          <span className="font-medium text-[var(--color-ink)]">
            {categories[hover.ci]} · {monthLabel(months[hover.mi])} ·{" "}
            {gbp(values[hover.ci][hover.mi] ?? 0, 0)}
          </span>
        ) : (
          "Hover a segment · click a column to open that month"
        )}
      </p>
    </div>
  );
}
