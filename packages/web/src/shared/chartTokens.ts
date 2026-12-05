/** Shared chart language — thin strokes, calm but not grey-ink. */

export const CHART_FONT = "Inter, ui-sans-serif, system-ui";

export const CHART_STROKE = {
  actual: 1.2,
  forecast: 0.9,
  flow: 1.05,
  grid: 0.7,
  zero: 0.8,
  crosshair: 0.85,
  marker: 1.15,
} as const;

/**
 * Statement = deep slate-teal (same family as the brand accent); forecast =
 * muted amber. Separable at a glance at the Today join — still calm, not neon.
 */
export const CHART_COLOR = {
  actual: "#2a6b78",
  forecast: "#b8884e",
  muted: "#7f94a3",
  compare: "#6a8094",
  warn: "#b8924a",
  loss: "#e04f5f",
  gain: "#1f9d6a",
  tick: "#8a9aab",
  // Neutral grey so grid lines read on light and dark cards alike.
  grid: "rgba(128, 140, 155, 0.14)",
  gridZero: "rgba(128, 140, 155, 0.32)",
  hair: "rgba(42, 107, 120, 0.4)",
  sheen: "#ffffff",
} as const;

export const CHART_FILL = {
  actualTop: 0.14,
  actualMid: 0.05,
  actualBot: 0.01,
  /** Muted forecast fan — amber wash at low opacity. */
  forecastBand: 0.14,
  deep: 0.06,
  drawdown: "rgba(224, 79, 95, 0.09)",
} as const;

/** Sizes in CSS px — line charts size their viewBox to the box, so SVG text is real pixels. */
export const CHART_TYPE = {
  tick: 11,
  endLabel: 11,
  pin: 11,
  pinDate: 10,
  title: 13,
  subtitle: 11,
  readoutTitle: 10,
  readout: 12,
  legend: 10,
} as const;

/**
 * Categorical slices for allocation / multi-series. Every hue is a different
 * family (teal, amber, green, violet, cobalt, rose, olive, taupe) so
 * neighbouring bands and stacked segments stay tellable apart — the earlier
 * run of three slate-blues did not.
 */
export const CHART_SERIES = [
  CHART_COLOR.actual,
  CHART_COLOR.forecast,
  CHART_COLOR.gain,
  "#6b5ca5",
  "#3f6fb5",
  "#c2566a",
  "#8a8f2e",
  "#8c6d5a",
] as const;
