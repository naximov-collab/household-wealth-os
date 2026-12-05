/** Shared SVG line geometry — same language as the Calendar ribbon. */

type Pt = { x: number; y: number };

export function compactGbp(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}£${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 1000) return `${sign}£${Math.round(abs / 1000)}k`;
  return `${sign}£${Math.round(abs)}`;
}

export function yDomain(
  vals: number[],
  opts?: { includeZero?: boolean },
): { y0: number; y1: number } {
  const includeZero = opts?.includeZero !== false;
  const min = Math.min(...vals, includeZero ? 0 : vals[0] ?? 0);
  const max = Math.max(...vals, includeZero ? 0 : vals[0] ?? 0);
  const span = max - min || 1;
  // The floor of 1 only steadies a flat line: on a chart of fractions (5.2 = +520%) it would add 100 points.
  const pad = Math.max(span * 0.16, Math.abs(max || min) * 0.08, max === min ? 1 : 0);
  return { y0: min - pad, y1: max + pad };
}

/**
 * Axis ticks at round steps (1, 2, 2.5 or 5 times a power of ten) inside the
 * domain, so an axis reads 0 / +250% / +500% rather than the padded edges'
 * +618% / −145%. About `target` gaps; null when fewer than two ticks fit.
 */
export function niceTicks(y0: number, y1: number, target = 3): number[] | null {
  const span = y1 - y0;
  if (!(span > 0) || !Number.isFinite(span)) return null;
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999)!;
  const ticks: number[] = [];
  for (let k = Math.ceil(y0 / step); k * step <= y1 + step * 1e-9; k++) ticks.push(Number((k * step).toPrecision(12)) || 0);
  return ticks.length >= 2 ? ticks : null;
}

export function evenXs(n: number, x0: number, width: number): number[] {
  if (n <= 1) return [x0 + width / 2];
  return Array.from({ length: n }, (_, i) => x0 + (i / (n - 1)) * width);
}

export function smoothLine(pts: Pt[], tension = 0.2): string {
  if (pts.length === 0) return "";
  if (pts.length < 3) {
    return pts
      .map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
  }
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) * tension;
    const c1y = p1.y + (p2.y - p0.y) * tension;
    const c2x = p2.x - (p3.x - p1.x) * tension;
    const c2y = p2.y - (p3.y - p1.y) * tension;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/** The band between two lines over the same xs: along `a`, then back along `b`. */
export function bandBetween(a: Pt[], b: Pt[]): string {
  if (a.length < 2 || b.length < 2) return "";
  return `${smoothLine(a)} L ${smoothLine([...b].reverse()).slice(2)} Z`;
}

export function areaToY(pts: Pt[], yClose: number): string {
  if (pts.length === 0) return "";
  const line = smoothLine(pts);
  const last = pts[pts.length - 1];
  const first = pts[0];
  return `${line} L ${last.x.toFixed(1)} ${yClose.toFixed(1)} L ${first.x.toFixed(1)} ${yClose.toFixed(1)} Z`;
}

/** Rough rendered width of an SVG label at `size` units (UI sans glyphs ≈ 0.6em). */
export function labelWidth(label: string, size: number): number {
  return label.length * size * 0.6;
}

/** Keep a middle-anchored label inside the 0…width box. */
export function clampLabelX(
  x: number,
  label: string,
  size: number,
  width: number,
): number {
  const half = labelWidth(label, size) / 2 + 1;
  if (width <= half * 2) return width / 2;
  return Math.min(Math.max(x, half), width - half);
}

/** Distance between hover-pin baselines. */
export const PIN_LINE = 13;
/** Pixels of glyph plus the white halo above a pin baseline. */
const PIN_ASCENT = 11;
const PIN_DESCENT = 4;
const PIN_ABOVE = 6;
const PIN_BELOW = 14;

/**
 * How far above the point the pin stack reaches.
 * Flip the stack under the point when `pinY - pinStackClearance(n) < 2`,
 * or the plot's overflow:hidden cuts the top line (the calendar cash figure).
 */
export function pinStackClearance(count: number, line = PIN_LINE): number {
  const n = Math.max(count, 1);
  return PIN_ABOVE + (n - 1) * line + PIN_ASCENT;
}

/**
 * Baseline for each pin line. `flipDown` draws the stack under the point.
 * Either way the block is shifted so the halo stays inside 1…boxH-1.
 */
export function pinLineYs(args: {
  pinY: number;
  count: number;
  boxH: number;
  flipDown: boolean;
  line?: number;
}): number[] {
  const line = args.line ?? PIN_LINE;
  const n = Math.max(0, args.count);
  if (n === 0) return [];
  const raw = args.flipDown
    ? Array.from({ length: n }, (_, i) => args.pinY + PIN_BELOW + i * line)
    : Array.from(
        { length: n },
        (_, i) => args.pinY - PIN_ABOVE - (n - 1 - i) * line,
      );
  const top = Math.min(...raw) - PIN_ASCENT;
  const bot = Math.max(...raw) + PIN_DESCENT;
  let dy = 0;
  if (top < 1) dy = 1 - top;
  if (bot + dy > args.boxH - 1) dy += args.boxH - 1 - (bot + dy);
  if (Math.min(...raw) - PIN_ASCENT + dy < 1) {
    dy = 1 - (Math.min(...raw) - PIN_ASCENT);
  }
  return raw.map((y) => y + dy);
}

/**
 * Place the pin beside the point, on the side that fits.
 * `preferEnd` is the side the chart wanted (label to the left of a late point).
 */
export function pinTextAnchor(
  pointX: number,
  lines: string[],
  size: number,
  width: number,
  preferEnd: boolean,
): { x: number; anchor: "start" | "end" } {
  const widest = Math.max(0, ...lines.map((l) => labelWidth(l, size)));
  const gap = 7;
  const pad = 2;
  const startFits = pointX + gap + widest <= width - pad;
  const endFits = pointX - gap - widest >= pad;
  if (preferEnd && endFits) return { x: pointX - gap, anchor: "end" };
  if (!preferEnd && startFits) return { x: pointX + gap, anchor: "start" };
  if (endFits) return { x: pointX - gap, anchor: "end" };
  if (startFits) return { x: pointX + gap, anchor: "start" };
  if (preferEnd) {
    return {
      x: Math.max(pad + widest, Math.min(pointX - gap, width - pad)),
      anchor: "end",
    };
  }
  return {
    x: Math.max(pad, Math.min(pointX + gap, width - pad - widest)),
    anchor: "start",
  };
}

/** Breathing room between two neighbouring axis labels, in axis units. */
const AXIS_LABEL_GAP = 8;

/** Month strides that keep January (the year label) on the axis. */
const MONTH_STRIDES = [1, 2, 3, 4, 6, 12];

/**
 * Indices that get an x-axis label.
 *
 * The stride grows until the widest label fits between neighbours at the
 * current box width, so a 324 px phone never draws "Ma" under "Sep". With
 * `janIndex` (month grain) the stride snaps to 1/2/3/4/6/12·n months and is
 * phased so every January — drawn as the year — is a tick. The last point is
 * labelled too when it does not collide with the tick before it.
 */
export function xAxisTicks(args: {
  xs: number[];
  labels: string[];
  size: number;
  /** Floor for the stride — the sparser rhythm the design wants on wide boxes. */
  minEvery: number;
  /** Index of any January point; enables the month snapping described above. */
  janIndex?: number | null;
}): number[] {
  const { xs, labels, size, janIndex } = args;
  const n = Math.min(xs.length, labels.length);
  if (n === 0) return [];
  if (n === 1) return [0];
  const perIdx = Math.max((xs[n - 1] - xs[0]) / (n - 1), 0.01);
  const widest = Math.max(...labels.map((l) => labelWidth(l, size)));
  const fits = Math.ceil((widest + AXIS_LABEL_GAP) / perIdx);
  let every = Math.max(1, args.minEvery, fits);
  let phase = 0;
  if (janIndex != null && janIndex >= 0) {
    every =
      MONTH_STRIDES.find((s) => s >= every) ?? Math.ceil(every / 12) * 12;
    phase = ((janIndex % every) + every) % every;
  }
  const out: number[] = [];
  for (let i = phase; i < n; i += every) out.push(i);
  const last = n - 1;
  const prev = out[out.length - 1];
  if (prev == null) return [last];
  if (prev === last) return out;
  const need =
    (labelWidth(labels[prev], size) + labelWidth(labels[last], size)) / 2 +
    AXIS_LABEL_GAP;
  if (xs[last] - xs[prev] >= need) out.push(last);
  return out;
}
