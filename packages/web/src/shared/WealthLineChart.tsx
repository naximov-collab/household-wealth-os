import { useId } from "react";
import { ChartReadout, useChartHover } from "@/shared/chartHover";
import {
  areaToY,
  bandBetween,
  clampLabelX,
  compactGbp,
  evenXs,
  labelWidth,
  niceTicks,
  pinLineYs,
  pinStackClearance,
  pinTextAnchor,
  smoothLine,
  xAxisTicks,
  yDomain,
} from "@/shared/chartGeom";
import {
  CHART_COLOR,
  CHART_FILL,
  CHART_FONT,
  CHART_STROKE,
  CHART_TYPE,
} from "@/shared/chartTokens";
import { gbp } from "@/shared/format";
import { useMeasuredWidth } from "@/shared/useMeasuredWidth";

export type WealthLineKind = "historic" | "forecast" | "compare" | "drawdown";

type WealthLineAxis = {
  key: string;
  label: string;
  hoverLabel: string;
};

type WealthLineSeries = {
  id: string;
  label: string;
  kind: WealthLineKind;
  values: Array<number | null>;
};

/** Fallback before the first measurement; the SVG then draws 1 unit = 1 CSS px. */
const DEFAULT_W = 720;
/** Below this the pin text moves out of the plot into the HTML readout. */
const COMPACT_W = 560;
/** Gutters in px. The right one grows for end-of-line labels, the left for wide ticks. */
const PAD = { l: 38, r: 14, t: 6, b: 20 };

function seriesColor(kind: WealthLineKind): string {
  if (kind === "forecast") return CHART_COLOR.forecast;
  if (kind === "compare") return CHART_COLOR.compare;
  if (kind === "drawdown") return CHART_COLOR.loss;
  return CHART_COLOR.actual;
}

function prefersReduce(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Compressed dusk-blue ribbon — Calendar hover language, Historic not Actual. */
export function WealthLineChart({
  title,
  caption,
  axis,
  series,
  formatValue = (v) => gbp(v, 0),
  formatTick = compactGbp,
  includeZero,
  shadeGap,
  emptyText = "No points yet.",
  ariaLabel,
}: {
  /**
   * Shade between the solid line and the first dashed one: green where the
   * solid is ahead, red where it's behind, and name both lines at their ends.
   * For "this way vs that way" charts, where the gap is the whole story.
   */
  shadeGap?: boolean;
  title?: string;
  caption?: string;
  axis: WealthLineAxis[];
  series: WealthLineSeries[];
  formatValue?: (v: number) => string;
  formatTick?: (v: number) => string;
  includeZero?: boolean;
  emptyText?: string;
  ariaLabel?: string;
}) {
  const uid = useId().replace(/:/g, "");
  // 1 unit = 1 CSS px once measured, so ticks and labels keep their size on a phone.
  const [plotRef, W] = useMeasuredWidth(DEFAULT_W);
  const compact = W < COMPACT_W;
  // Taller on a narrow box: the line needs slope and a finger needs room.
  const PLOT_H = compact ? 136 : 100;
  const n = axis.length;
  const vals = series.flatMap((s) =>
    s.values.filter((v): v is number => v != null && Number.isFinite(v)),
  );
  const domain = vals.length
    ? yDomain(vals, { includeZero: includeZero ?? vals.some((v) => v < 0) })
    : { y0: 0, y1: 1 };
  const yTicks =
    niceTicks(domain.y0, domain.y1) ??
    [domain.y0, (domain.y0 + domain.y1) / 2, 0, domain.y1]
      .filter((v) => v >= domain.y0 && v <= domain.y1)
      .filter((v, i, a) => a.findIndex((x) => Math.abs(x - v) < (domain.y1 - domain.y0) * 0.08) === i)
      .sort((a, b) => a - b);
  const dualRibbon =
    series.some((s) => s.kind === "historic" || s.kind === "drawdown") &&
    series.some((s) => s.kind === "forecast");
  /**
   * End-of-line labels clash with dual ribbons; one-series valuation keeps
   * them on a wide box. On a narrow one the readout above the plot names the
   * series instead, so the whole width goes to the line.
   */
  const showEndLabels = !dualRibbon && !compact;
  // Gutters grow with the text they hold, so "-125.5%" or "Saved so far" is
  // never cut by the plot's overflow: hidden.
  const padL = Math.max(
    PAD.l,
    ...yTicks.map((v) => labelWidth(formatTick(v), CHART_TYPE.tick) + 12),
  );
  const padR = Math.max(
    PAD.r,
    ...(showEndLabels
      ? series
          .filter((s) => s.kind !== "compare" || shadeGap)
          .map((s) => labelWidth(s.label, CHART_TYPE.endLabel) + 14)
      : []),
  );
  const innerW = W - padL - padR;
  const xs = evenXs(Math.max(n, 1), padL, innerW);
  const {
    hoverIndex,
    hairX,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
  } = useChartHover(xs);

  if (n === 0 || vals.length === 0) {
    return <p className="text-sm text-[var(--color-muted)]">{emptyText}</p>;
  }

  const innerH = PLOT_H;
  const H = PAD.t + PLOT_H + PAD.b;

  function yAt(v: number) {
    return PAD.t + (1 - (v - domain.y0) / (domain.y1 - domain.y0 || 1)) * innerH;
  }

  const live = hoverIndex != null;
  const active = hoverIndex ?? n - 1;
  const row = axis[active];
  const reduce = prefersReduce();

  const axisTicks = new Set(
    xAxisTicks({
      xs,
      labels: axis.map((p) => p.label),
      size: CHART_TYPE.tick,
      minEvery: Math.max(1, Math.ceil(n / 7)),
    }),
  );

  const drawn = series.map((s) => {
    const pts = s.values
      .map((v, i) => (v == null ? null : { x: xs[i], y: yAt(v) }))
      .filter((p): p is { x: number; y: number } => p != null);
    return {
      ...s,
      color: seriesColor(s.kind),
      dashed: s.kind === "forecast" || s.kind === "compare",
      pts,
      path: smoothLine(pts),
    };
  });

  const fillSeries = drawn.find((s) => s.kind === "historic" || s.kind === "drawdown");
  const fillClose =
    fillSeries?.kind === "drawdown" ? yAt(0) : yAt(Math.max(0, domain.y0));
  // Ahead / behind shading: the band between the solid line and the comparison,
  // clipped to the region above the comparison (green) and below it (red).
  const gapBase = shadeGap && fillSeries?.kind === "historic" ? drawn.find((s) => s.kind === "compare") : undefined;
  const gap = (() => {
    if (!gapBase || !fillSeries) return null;
    const both = fillSeries.values.flatMap((v, i) => {
      const b = gapBase.values[i];
      return v == null || b == null ? [] : [{ a: { x: xs[i], y: yAt(v) }, b: { x: xs[i], y: yAt(b) } }];
    });
    if (both.length < 2) return null;
    const a = both.map((p) => p.a);
    const b = both.map((p) => p.b);
    const base = smoothLine(b);
    const x0 = b[0].x.toFixed(1);
    const x1 = b[b.length - 1].x.toFixed(1);
    return {
      band: bandBetween(a, b),
      above: `${base} L ${x1} ${PAD.t - 2} L ${x0} ${PAD.t - 2} Z`,
      below: `${base} L ${x1} ${PAD.t + innerH + 2} L ${x0} ${PAD.t + innerH + 2} Z`,
    };
  })();
  const histFill =
    !gap && fillSeries && fillSeries.pts.length
      ? areaToY(fillSeries.pts, fillClose)
      : "";

  const hx = live && hairX != null ? hairX : null;
  const pinVals = drawn
    .map((s) => {
      const v = s.values[active];
      if (v == null) return null;
      return { kind: s.kind, color: s.color, dashed: s.dashed, v, y: yAt(v) };
    })
    .filter((p): p is NonNullable<typeof p> => p != null);
  const pinY = pinVals[0]?.y ?? PAD.t + innerH / 2;
  const pinFlipL = hx != null && hx > W * 0.64;

  const histV = pinVals.find((p) => p.kind === "historic" || p.kind === "drawdown");
  const futV = pinVals.find((p) => p.kind === "forecast");
  const extraV = pinVals.filter((p) => p.kind === "compare");
  // Each value in its own series colour, so a two-line pin reads without a legend.
  const pinLines: Array<{ text: string; color: string }> = [
    { text: row?.hoverLabel ?? "", color: CHART_COLOR.tick },
    ...(histV != null ? [{ text: formatValue(histV.v), color: histV.color }] : []),
    ...(futV != null && histV == null
      ? [{ text: formatValue(futV.v), color: futV.color }]
      : []),
    ...(futV != null && histV != null
      ? [{ text: `fc ${formatValue(futV.v)}`, color: futV.color }]
      : []),
    ...extraV.map((p) => ({ text: formatValue(p.v), color: p.color })),
  ].filter((l) => !!l.text);
  // Flip under the point once the stack would leave the SVG. Overflow on the
  // plot is hidden, so a label above y=0 is cut — the calendar cash callout.
  const pinFlipDown = pinY - pinStackClearance(pinLines.length) < 2;
  const pinYs = pinLineYs({
    pinY,
    count: pinLines.length,
    boxH: H,
    flipDown: pinFlipDown,
  });
  const pinPlaced =
    hx == null
      ? { x: 0, anchor: "start" as const }
      : pinTextAnchor(
          hx,
          pinLines.map((l) => l.text),
          CHART_TYPE.pin,
          W,
          pinFlipL,
        );
  const readoutRows = series
    .map((s, i) => {
      const v = s.values[active];
      if (v == null) return null;
      return {
        label: s.label,
        color: drawn[i].color,
        dashed: drawn[i].dashed,
        value: formatValue(v),
      };
    })
    .filter((r): r is NonNullable<typeof r> => r != null);

  const lastOf = (kind: WealthLineKind) => {
    const s = drawn.find((d) => d.kind === kind);
    if (!s) return null;
    for (let i = n - 1; i >= 0; i--) {
      if (s.values[i] != null) return { i, v: s.values[i] as number, s };
    }
    return null;
  };
  const lastHist = lastOf("historic") ?? lastOf("drawdown");
  const lastFut = lastOf("forecast");
  const lastCmp = gap ? lastOf("compare") : null;
  // Two end labels never sit on top of each other: the lower one moves down.
  const endY = (v: number) => Math.min(H - 4, Math.max(12, yAt(v) + 3.5));
  let histLabelY = lastHist ? endY(lastHist.v) : 0;
  let cmpLabelY = lastCmp ? endY(lastCmp.v) : 0;
  if (lastHist && lastCmp && Math.abs(histLabelY - cmpLabelY) < 12) {
    const mid = (histLabelY + cmpLabelY) / 2;
    const histBelow = lastHist.v < lastCmp.v;
    histLabelY = Math.min(H - 4, Math.max(12, mid + (histBelow ? 6 : -6)));
    cmpLabelY = Math.min(H - 4, Math.max(12, mid + (histBelow ? -6 : 6)));
  }

  return (
    <div>
      {title || caption ? (
        <div className="mb-0.5 min-w-0">
          {title ? (
            <h3 className="text-[13px] font-semibold tracking-tight text-[var(--color-ink)]">
              {title}
            </h3>
          ) : null}
          {caption ? (
            <p className="text-[11px] text-[var(--color-muted)]">{caption}</p>
          ) : null}
        </div>
      ) : null}
      {compact && row ? (
        <div className="mb-0.5">
          <ChartReadout
            title={row.hoverLabel}
            rows={readoutRows}
            live={live}
            labels={series.length > 1}
          />
        </div>
      ) : null}
      <div ref={plotRef} className="cf-live-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={ariaLabel ?? title ?? "Chart"}
          onPointerMove={(e) => onPointerMove(e, W)}
          onPointerDown={(e) => onPointerDown(e, W)}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerLeave}
          onPointerCancel={onPointerCancel}
          style={{ cursor: "crosshair", overflow: "visible" }}
        >
          <defs>
            <linearGradient id={`wl-a-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={fillSeries ? seriesColor(fillSeries.kind) : CHART_COLOR.actual}
                stopOpacity={
                  fillSeries?.kind === "drawdown" ? 0.16 : CHART_FILL.actualTop
                }
              />
              <stop
                offset="55%"
                stopColor={fillSeries ? seriesColor(fillSeries.kind) : CHART_COLOR.actual}
                stopOpacity={CHART_FILL.actualMid}
              />
              <stop
                offset="100%"
                stopColor={fillSeries ? seriesColor(fillSeries.kind) : CHART_COLOR.actual}
                stopOpacity={CHART_FILL.actualBot}
              />
            </linearGradient>
            <clipPath id={`wl-plot-${uid}`}>
              <rect x={padL} y={PAD.t} width={innerW} height={innerH} rx="2" />
            </clipPath>
            {gap ? (
              <>
                <clipPath id={`wl-up-${uid}`}>
                  <path d={gap.above} />
                </clipPath>
                <clipPath id={`wl-dn-${uid}`}>
                  <path d={gap.below} />
                </clipPath>
              </>
            ) : null}
          </defs>

          {yTicks.map((v) => (
            <g key={`y-${v}`}>
              <line
                x1={padL}
                x2={W - padR}
                y1={yAt(v)}
                y2={yAt(v)}
                stroke={Math.abs(v) < 1e-9 ? CHART_COLOR.gridZero : CHART_COLOR.grid}
                strokeWidth={CHART_STROKE.grid}
              />
              <text
                x={padL - 8}
                y={yAt(v) + 3.5}
                textAnchor="end"
                fill={CHART_COLOR.tick}
                fontSize={CHART_TYPE.tick}
                fontFamily={CHART_FONT}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatTick(v)}
              </text>
            </g>
          ))}

          {axis.map((p, i) =>
            axisTicks.has(i) ? (
              <text
                key={`t-${p.key}`}
                x={clampLabelX(xs[i], p.label, CHART_TYPE.tick, W)}
                y={H - 5}
                textAnchor="middle"
                fill={CHART_COLOR.tick}
                fontSize={CHART_TYPE.tick}
                fontFamily={CHART_FONT}
              >
                {p.label}
              </text>
            ) : null,
          )}

          <g clipPath={`url(#wl-plot-${uid})`}>
            {gap ? (
              <g className={reduce ? undefined : "cf-live-fill"}>
                <path d={gap.band} fill={CHART_COLOR.gain} fillOpacity={0.22} clipPath={`url(#wl-up-${uid})`} />
                <path d={gap.band} fill={CHART_COLOR.loss} fillOpacity={0.2} clipPath={`url(#wl-dn-${uid})`} />
              </g>
            ) : null}
            {histFill ? (
              <path
                d={histFill}
                fill={`url(#wl-a-${uid})`}
                className={reduce ? undefined : "cf-live-fill"}
              />
            ) : null}
            {drawn.map((s) =>
              s.path ? (
                s.dashed ? (
                  // Clip reveal: the dash-offset draw needs pathLength=1,
                  // which would turn "4 4" into a solid line.
                  <g
                    key={s.id}
                    className={reduce ? undefined : "cf-live-reveal-forecast"}
                  >
                    <path
                      d={s.path}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={CHART_STROKE.forecast}
                      vectorEffect="nonScalingStroke"
                      strokeDasharray="5 4"
                      strokeLinejoin="round"
                      strokeLinecap="butt"
                      opacity={0.7}
                    />
                  </g>
                ) : (
                  <path
                    key={s.id}
                    d={s.path}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={CHART_STROKE.actual}
                    vectorEffect="nonScalingStroke"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    pathLength={1}
                    className={reduce ? undefined : "cf-live-draw"}
                  />
                )
              ) : null,
            )}
            {n === 1 && fillSeries && fillSeries.values[0] != null ? (
              <circle
                cx={xs[0]}
                cy={yAt(fillSeries.values[0])}
                r={3}
                fill="#fff"
                stroke={seriesColor(fillSeries.kind)}
                strokeWidth={CHART_STROKE.marker}
              />
            ) : null}
          </g>

          {showEndLabels && lastHist ? (
            <text
              x={Math.min(xs[lastHist.i] + 8, W - 6)}
              y={histLabelY}
              fill={lastHist.s.color}
              fontSize={CHART_TYPE.endLabel}
              fontWeight={500}
              fontFamily={CHART_FONT}
            >
              {lastHist.s.label}
            </text>
          ) : null}
          {showEndLabels && lastCmp ? (
            <text
              x={Math.min(xs[lastCmp.i] + 8, W - 6)}
              y={cmpLabelY}
              fill={lastCmp.s.color}
              fontSize={CHART_TYPE.endLabel}
              fontFamily={CHART_FONT}
            >
              {lastCmp.s.label}
            </text>
          ) : null}
          {showEndLabels && lastFut && lastFut.i !== lastHist?.i ? (
            <text
              x={Math.min(xs[lastFut.i] + 8, W - 6)}
              y={Math.min(H - 4, Math.max(12, yAt(lastFut.v) + 8))}
              fill={lastFut.s.color}
              fontSize={CHART_TYPE.endLabel}
              fontWeight={500}
              fontFamily={CHART_FONT}
            >
              {lastFut.s.label}
            </text>
          ) : null}

          {hx != null && row ? (
            <g pointerEvents="none">
              <line
                x1={hx}
                x2={hx}
                y1={PAD.t}
                y2={PAD.t + innerH}
                stroke={CHART_COLOR.hair}
                strokeWidth={CHART_STROKE.crosshair}
              />
              {pinVals.map((p) => (
                <g key={`${p.kind}-${p.y}`} transform={`translate(${hx} ${p.y})`}>
                  <circle
                    r={p.dashed ? 3 : 3.5}
                    fill="#fff"
                    stroke={p.color}
                    strokeWidth={p.dashed ? 1 : CHART_STROKE.marker}
                    strokeDasharray={p.dashed ? "2 1.4" : undefined}
                  />
                  {p.dashed ? null : <circle r={1.3} fill={p.color} />}
                </g>
              ))}
              {compact
                ? null
                : pinLines.map((line, i) => (
                    <text
                      key={`${line.text}-${i}`}
                      x={pinPlaced.x}
                      y={pinYs[i]}
                      textAnchor={pinPlaced.anchor}
                      fill={line.color}
                      fontSize={i === 0 ? CHART_TYPE.pinDate : CHART_TYPE.pin}
                      fontWeight={i === 0 ? 500 : 600}
                      fontFamily={CHART_FONT}
                      style={{
                        paintOrder: "stroke",
                        stroke: "#fff",
                        strokeWidth: 3,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {line.text}
                    </text>
                  ))}
            </g>
          ) : null}
        </svg>
      </div>
    </div>
  );
}
