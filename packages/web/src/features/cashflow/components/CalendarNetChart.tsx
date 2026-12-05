import { useEffect, useId, useMemo, useRef, useState } from "react";
import { monthLabel, type TimelineMonth } from "@investment-tracker/core";
import { useChartHover } from "@/shared/chartHover";
import {
  buildLiveChartPoints,
  liveChartCaption,
  type CalendarDayCell,
  type CalendarZoom,
  type LiveChartPoint,
} from "@/features/cashflow/lib/calendarModel";
import { prefersReducedMotion } from "@/features/cashflow/lib/calendarVirtual";
import {
  areaBetween,
  areaToY,
  compactGbp,
  easeOutCubic,
  evenXs,
  finiteNums,
  forecastFanSigma,
  mixSamples,
  plotSeries,
  resampleSeries,
  smoothLine,
  yAtX,
  yDomain,
  type RibbonSample,
} from "@/features/cashflow/lib/liveChartGeom";
import {
  clampLabelX,
  pinLineYs,
  pinStackClearance,
  pinTextAnchor,
  xAxisTicks,
} from "@/shared/chartGeom";
import { useMeasuredWidth } from "@/shared/useMeasuredWidth";
import {
  CHART_COLOR,
  CHART_FILL,
  CHART_FONT,
  CHART_STROKE,
} from "@/shared/chartTokens";
import { cn, gbp } from "@/shared/format";

const ACTUAL = CHART_COLOR.actual;
const FORECAST = CHART_COLOR.forecast;
const COMPACT_W = 560;
const PAD = { l: 46, r: 14, t: 8, b: 20 };
const SAMPLE_N = 80;
const MORPH_MS = 640;
/** Text drawn inside the SVG — real pixels now that the viewBox matches the box. */
const TYPE = { tick: 10, pin: 11, pinDate: 10, today: 9 } as const;

function signedGbp(v: number): string {
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${gbp(Math.abs(v), 0)}`;
}

function pointLabel(key: string, zoom: CalendarZoom): string {
  if (zoom === "year") return monthLabel(key);
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    const d = Number(key.slice(8, 10));
    return `${d} ${monthLabel(key.slice(0, 7))}`;
  }
  return monthLabel(key);
}

function hoverPinLines(
  row: LiveChartPoint | undefined,
  zoom: CalendarZoom,
  histV: number | null,
  futV: number | null,
  stock: boolean,
): string[] {
  const date = row ? pointLabel(row.key, zoom) : "";
  const lines = [date];
  if (stock && row?.overallTotal != null) {
    lines.push(`Cash ${gbp(row.overallTotal, 0)}`);
    if (row.monthNet != null && (zoom === "year" || row.monthNet !== 0)) {
      lines.push(`${zoom === "year" ? "Month" : "Day"} ${signedGbp(row.monthNet)}`);
    }
    return lines.filter(Boolean);
  }
  if (histV != null) {
    lines.push(`Historic ${gbp(histV, 0)}`);
  }
  if (futV != null) {
    lines.push(`Forecast ${gbp(futV, 0)}`);
  }
  return lines.filter(Boolean);
}

function stickyFlip(
  held: { current: boolean },
  turnOn: boolean,
  turnOff: boolean,
): boolean {
  if (turnOn) held.current = true;
  else if (turnOff) held.current = false;
  return held.current;
}

function samplesOf(
  points: Array<{
    historic: number | null;
    forecast: number | null;
    monthNet: number | null;
    hits: number;
  }>,
  zoom: CalendarZoom,
): RibbonSample[] {
  const histNets = points
    .filter((p) => p.hits > 0)
    .map((p) => p.monthNet)
    .filter((v): v is number => v != null);
  // Fan only on year ribbon: ±1σ of recent historic month nets (see forecastFanSigma).
  const sigma = zoom === "year" ? forecastFanSigma(histNets) : 0;
  return resampleSeries(
    points.map((p) => {
      const f = p.forecast;
      const band = f != null && sigma > 0;
      return {
        historic: p.historic,
        forecast: f,
        forecastLo: band ? f - sigma : null,
        forecastHi: band ? f + sigma : null,
      };
    }),
    SAMPLE_N,
  );
}

/** Living month-net ribbon — draws on, tracks the pointer, morphs with zoom. */
export function CalendarNetChart({
  months,
  zoom,
  focusedMonth,
  selectedDate,
  dayCells,
}: {
  months: TimelineMonth[];
  zoom: CalendarZoom;
  focusedMonth: string | null;
  selectedDate: string | null;
  dayCells: CalendarDayCell[];
}) {
  const uid = useId().replace(/:/g, "");
  const reduce = prefersReducedMotion();
  const flipLRef = useRef(false);
  const flipDownRef = useRef(false);
  const points = useMemo(
    () =>
      buildLiveChartPoints({
        months,
        zoom,
        focusedMonth,
        selectedDate,
        dayCells,
      }),
    [months, zoom, focusedMonth, selectedDate, dayCells],
  );

  const n = points.length;
  const targetSamples = useMemo(() => samplesOf(points, zoom), [points, zoom]);
  // Domain from visible nets only — never fan extrema (those polluted month zoom).
  const vals = finiteNums(
    points.flatMap((p) => [p.historic, p.forecast]),
  );
  const stockChart = points.some((p) => p.overallTotal != null);
  const targetY = yDomain(vals.length ? vals : [0], {
    includeZero: !stockChart,
  });
  // 1 unit = 1 CSS px once measured, so text keeps its size on a phone.
  const [plotRef, W] = useMeasuredWidth();
  const compact = W < COMPACT_W;
  // Phone: room for a finger. A wide monitor was a 104px strip across the card.
  const PLOT_H = compact ? 150 : W >= 1400 ? Math.round(Math.min(220, W * 0.13)) : 104;

  const [shown, setShown] = useState<{
    y0: number;
    y1: number;
    samples: RibbonSample[];
  }>(() => ({ ...targetY, samples: targetSamples }));
  const fromRef = useRef(shown);

  useEffect(() => {
    fromRef.current = shown;
  }, [shown]);

  useEffect(() => {
    // Month/day: snap the series. Mixing year samples into a 31-day path
    // left leftover first/last points that the cubic then scribbled.
    if (reduce || zoom !== "year") {
      setShown({ ...targetY, samples: targetSamples });
      return;
    }
    const from = fromRef.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const u = Math.min(1, (now - t0) / MORPH_MS);
      const e = easeOutCubic(u);
      if (u >= 1) {
        setShown({ ...targetY, samples: targetSamples });
        return;
      }
      setShown({
        y0: from.y0 + (targetY.y0 - from.y0) * e,
        y1: from.y1 + (targetY.y1 - from.y1) * e,
        samples: mixSamples(from.samples, targetSamples, e),
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [targetSamples, targetY.y0, targetY.y1, reduce, zoom]);

  const innerW = W - PAD.l - PAD.r;
  const xs = evenXs(Math.max(n, 1), PAD.l, innerW);
  const {
    hoverIndex,
    hairX,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
  } = useChartHover(xs);

  if (n < 2 || vals.length < 2) return null;

  const innerH = PLOT_H;
  const H = PAD.t + PLOT_H + PAD.b;
  const { y0, y1 } = shown;

  function yAt(v: number) {
    return PAD.t + (1 - (v - y0) / (y1 - y0 || 1)) * innerH;
  }
  const live = hoverIndex != null;
  const todayIdx = points.findIndex((p) => p.today);
  const active =
    hoverIndex ??
    (todayIdx >= 0 ? todayIdx : n - 1);
  const row = points[active];
  const histV = row?.historic ?? null;
  const futV = row?.forecast ?? null;

  const sampleXs = evenXs(shown.samples.length, PAD.l, innerW);
  const dayGrain = zoom !== "year";
  const histPts = dayGrain
    ? plotSeries(
        points.map((p) => p.historic),
        xs,
        yAt,
      )
    : plotSeries(
        shown.samples.map((s) => s.historic),
        sampleXs,
        yAt,
      );
  const futPts = dayGrain
    ? plotSeries(
        points.map((p) => p.forecast),
        xs,
        yAt,
      )
    : plotSeries(
        shown.samples.map((s) => s.forecast),
        sampleXs,
        yAt,
      );
  const fanHiPts = plotSeries(
    shown.samples.map((s) => s.forecastHi),
    sampleXs,
    yAt,
  );
  const fanLoPts = plotSeries(
    shown.samples.map((s) => s.forecastLo),
    sampleXs,
    yAt,
  );
  if (zoom === "year" && histPts.length && futPts.length) {
    const bridge = histPts[histPts.length - 1];
    if (futPts[0] && futPts[0].x >= bridge.x - 1) {
      futPts.unshift(bridge);
      if (fanHiPts[0] && fanHiPts[0].x >= bridge.x - 1) {
        fanHiPts.unshift(bridge);
        fanLoPts.unshift(bridge);
      }
    }
  }

  const strokeOf = smoothLine;
  const histPath = strokeOf(histPts);
  const futPath = strokeOf(futPts);
  const fillBase = stockChart ? yAt(y0) : yAt(0);
  const histFill = areaToY(histPts, fillBase, strokeOf);
  const fanFill = areaBetween(fanHiPts, fanLoPts);

  const yTicks = [y0, (y0 + y1) / 2, 0, y1]
    .filter((v) => v >= y0 && v <= y1)
    .filter((v, i, a) => a.findIndex((x) => Math.abs(x - v) < (y1 - y0) * 0.08) === i)
    .sort((a, b) => a - b);
  const axisTicks = new Set(
    xAxisTicks({
      xs,
      labels: points.map((p) => p.label),
      size: TYPE.tick,
      minEvery: zoom === "year" ? Math.max(3, Math.ceil(n / 10)) : Math.ceil(n / 7),
      janIndex:
        zoom === "year" ? points.findIndex((p) => p.key.endsWith("-01")) : null,
    }),
  );

  const hasHistoric = points.some((p) => p.historic != null);
  const hasForecast = points.some((p) => p.forecast != null);
  const bothSeries = hasHistoric && hasForecast;

  const hx = live && hairX != null ? hairX : null;
  const pathY =
    hx == null
      ? null
      : histV != null && histPts.length
        ? yAtX(histPts, hx)
        : futPts.length
          ? yAtX(futPts, hx)
          : null;
  const pinY =
    pathY ??
    (histV != null ? yAt(histV) : futV != null ? yAt(futV) : PAD.t + innerH / 2);
  if (hx == null) flipLRef.current = false;
  const pinFlipL =
    hx == null
      ? false
      : stickyFlip(flipLRef, hx > W * 0.72, hx < W * 0.5);
  const pinLines = hoverPinLines(row, zoom, histV, futV, stockChart);
  const pinClearance = pinStackClearance(pinLines.length);
  // The plot clips overflow. A high cash day used to draw "Cash £…" above the box.
  const pinFlipDown = stickyFlip(
    flipDownRef,
    pinY - pinClearance < 2,
    pinY - pinClearance > 14,
  );
  const pinYs = pinLineYs({
    pinY,
    count: pinLines.length,
    boxH: H,
    flipDown: pinFlipDown,
  });
  const pinPlaced =
    hx == null
      ? { x: 0, anchor: "start" as const }
      : pinTextAnchor(hx, pinLines, TYPE.pin, W, pinFlipL);
  const yearOverall = stockChart;
  const title = stockChart ? "Overall / Cash" : "Month net";
  // Readout in HTML, not SVG: the value you are swiping to must stay legible
  // on a phone, where the in-plot pin would be a few pixels tall.
  const [readDate, ...readValues] = pinLines;

  return (
    <div className="cf-fund-chart">
      <div className="mb-0.5 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 className="text-[13px] font-semibold tracking-tight text-[var(--color-ink)]">
            {title}
          </h3>
          {row ? (
            <p
              className="cf-live-readout flex flex-wrap items-baseline gap-x-2 text-[12px] tabular"
              aria-live="polite"
            >
              <span className="text-[var(--color-muted)]">
                {readDate}
                {!live && row.today ? " · today" : ""}
              </span>
              {readValues.map((v) => {
                const sp = v.indexOf(" ");
                const name = v.slice(0, sp);
                const val = v.slice(sp + 1);
                const tone =
                  name === "Forecast"
                    ? "text-[var(--color-forecast,#b8884e)]"
                    : name === "Day" || name === "Month"
                      ? val.startsWith("−")
                        ? "text-[var(--color-negative)]"
                        : "text-[var(--color-positive)]"
                      : "text-[var(--color-ink)]";
                return (
                  <span key={name} className="whitespace-nowrap">
                    <span className="text-[var(--color-muted)]">{name} </span>
                    <span className={cn("font-semibold", tone)}>{val}</span>
                  </span>
                );
              })}
            </p>
          ) : null}
        </div>
        <p className="text-[11px] text-[var(--color-muted)]">
          {liveChartCaption(
            zoom,
            focusedMonth,
            selectedDate,
            zoom === "year" ? points.map((p) => p.key) : undefined,
            stockChart,
          )}
          {yearOverall ? (
            <span className="mt-0.5 block">
              Solid = cash on that date · dashed
              {zoom === "year" ? "/shaded" : ""} = projected
              {zoom === "year" ? " savings" : ""}. {compact ? "Press and drag to read a day." : ""}
            </span>
          ) : bothSeries ? (
            <span className="mt-0.5 block">
              Solid = statement · dashed
              {zoom === "year" ? "/shaded" : ""} = forecast.
            </span>
          ) : hasHistoric ? (
            <span className="mt-0.5 block">
              Solid line is money already in a statement.
            </span>
          ) : hasForecast ? (
            <span className="mt-0.5 block">
              {zoom === "year"
                ? "Dashed/shaded = forecast — run-rate and planned."
                : "Dashed = forecast — planned days and run-rate."}
            </span>
          ) : null}
        </p>
      </div>
      <div ref={plotRef} className="cf-fund-plot cf-live-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={title}
          onPointerMove={(e) => onPointerMove(e, W)}
          onPointerDown={(e) => onPointerDown(e, W)}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerLeave}
          onPointerCancel={onPointerCancel}
          style={{ cursor: "crosshair", overflow: "visible" }}
        >
          <defs>
            <linearGradient id={`cf-a-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={ACTUAL} stopOpacity={CHART_FILL.actualTop} />
              <stop offset="55%" stopColor={ACTUAL} stopOpacity={CHART_FILL.actualMid} />
              <stop offset="100%" stopColor={ACTUAL} stopOpacity={CHART_FILL.actualBot} />
            </linearGradient>
            <clipPath id={`cf-plot-${uid}`}>
              <rect x={PAD.l} y={PAD.t} width={innerW} height={innerH} rx="2" />
            </clipPath>
            <clipPath id={`cf-rise-${uid}`}>
              <rect
                className={reduce ? undefined : "cf-live-rise"}
                x={PAD.l}
                y={PAD.t}
                width={innerW}
                height={innerH}
              />
            </clipPath>
          </defs>

          {yTicks.map((v) => (
            <g key={`y-${v}`}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={yAt(v)}
                y2={yAt(v)}
                stroke={Math.abs(v) < 1 ? CHART_COLOR.gridZero : CHART_COLOR.grid}
                strokeWidth={CHART_STROKE.grid}
              />
              <text
                x={PAD.l - 8}
                y={yAt(v) + 3.5}
                textAnchor="end"
                fill={CHART_COLOR.tick}
                fontSize={TYPE.tick}
                fontFamily={CHART_FONT}
              >
                {compactGbp(v)}
              </text>
            </g>
          ))}

          {points.map((p, i) =>
            axisTicks.has(i) ? (
              <text
                key={`t-${p.key}`}
                x={clampLabelX(xs[i], p.label, TYPE.tick, W)}
                y={H - 5}
                textAnchor="middle"
                fill={CHART_COLOR.tick}
                fontSize={TYPE.tick}
                fontFamily={CHART_FONT}
              >
                {p.label}
              </text>
            ) : null,
          )}

          <g clipPath={`url(#cf-plot-${uid})`}>
            {todayIdx >= 0 ? (
              <rect
                x={xs[todayIdx] - 4}
                y={PAD.t}
                width={8}
                height={innerH}
                fill={ACTUAL}
                opacity={0.035}
              />
            ) : null}

            <g clipPath={`url(#cf-rise-${uid})`}>
              {histFill ? (
                <path d={histFill} fill={`url(#cf-a-${uid})`} className="cf-live-fill" />
              ) : null}
              {fanFill && zoom === "year" ? (
                <path
                  d={fanFill}
                  fill={FORECAST}
                  fillOpacity={CHART_FILL.forecastBand}
                  className="cf-live-fill"
                />
              ) : null}
            </g>

            {histPath ? (
              <path
                d={histPath}
                fill="none"
                stroke={ACTUAL}
                strokeWidth={CHART_STROKE.actual}
                vectorEffect="nonScalingStroke"
                strokeLinejoin="round"
                strokeLinecap="round"
                pathLength={1}
                className="cf-live-draw"
              />
            ) : null}
            {futPath ? (
              // Revealed with a clip rather than the dash-offset trick: that
              // trick needs pathLength=1, which turned "4 4" into a solid line.
              <g className="cf-live-reveal-forecast">
                <path
                  d={futPath}
                  fill="none"
                  stroke={FORECAST}
                  strokeWidth={CHART_STROKE.forecast}
                  vectorEffect="nonScalingStroke"
                  strokeDasharray="5 4"
                  strokeLinejoin="round"
                  strokeLinecap="butt"
                  opacity={0.85}
                />
              </g>
            ) : null}

            {points.map((p, i) =>
              p.hits > 0 && p.historic != null ? (
                <circle
                  key={`tick-${p.key}`}
                  cx={xs[i]}
                  cy={yAt(p.historic)}
                  r={1.2}
                  fill={ACTUAL}
                  opacity={0.32}
                />
              ) : null,
            )}
          </g>

          {todayIdx >= 0 && points[todayIdx].historic != null ? (
            <g pointerEvents="none">
              <circle
                className={reduce ? undefined : "cf-live-breath"}
                cx={xs[todayIdx]}
                cy={yAt(points[todayIdx].historic!)}
                r={7}
                fill={ACTUAL}
                opacity={0.08}
              />
              <circle
                cx={xs[todayIdx]}
                cy={yAt(points[todayIdx].historic!)}
                r={3}
                fill="#fff"
                stroke={ACTUAL}
                strokeWidth={CHART_STROKE.marker}
              />
              <text
                x={clampLabelX(xs[todayIdx], "Today", TYPE.today, W)}
                y={PAD.t + 11}
                textAnchor="middle"
                fill={CHART_COLOR.tick}
                fontSize={TYPE.today}
                fontWeight={500}
                fontFamily={CHART_FONT}
              >
                Today
              </text>
            </g>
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
              {histV != null ? (
                <g transform={`translate(${hx} ${yAt(histV)})`}>
                  <circle r={3.5} fill="#fff" stroke={ACTUAL} strokeWidth={CHART_STROKE.marker} />
                  <circle r={1.3} fill={ACTUAL} />
                </g>
              ) : null}
              {futV != null ? (
                <g transform={`translate(${hx} ${yAt(futV)})`}>
                  <circle r={3} fill="#fff" stroke={FORECAST} strokeWidth={1} strokeDasharray="2 1.4" />
                </g>
              ) : null}
              {!compact
                ? pinLines.map((line, i) => (
                    <text
                      key={`${i}-${line.startsWith("Historic") ? "h" : line.startsWith("Forecast") ? "f" : "d"}`}
                      x={pinPlaced.x}
                      y={pinYs[i]}
                      textAnchor={pinPlaced.anchor}
                      fill={
                        i === 0 || /^(Month|Day)\b/.test(line)
                          ? CHART_COLOR.tick
                          : line.startsWith("Forecast")
                            ? FORECAST
                            : ACTUAL
                      }
                      fontSize={i === 0 ? TYPE.pinDate : TYPE.pin}
                      fontWeight={i === 0 ? 500 : 600}
                      fontFamily={CHART_FONT}
                      style={{
                        paintOrder: "stroke",
                        stroke: "#fff",
                        strokeWidth: 3,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {line}
                    </text>
                  ))
                : null}
            </g>
          ) : null}
        </svg>
      </div>
    </div>
  );
}
