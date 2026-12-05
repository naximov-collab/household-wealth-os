/** Geometry for the living cashflow ribbon — SVG paths and morph samples. */

type Pt = { x: number; y: number };

export type RibbonSample = {
  historic: number | null;
  forecast: number | null;
  /** Fan envelope around forecast (same σ for all future points). */
  forecastLo: number | null;
  forecastHi: number | null;
};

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
  const includeZero = opts?.includeZero ?? true;
  const clean = finiteNums(vals);
  const rawMin = Math.min(...(clean.length ? clean : [0]));
  const rawMax = Math.max(...(clean.length ? clean : [0]));
  const min = includeZero ? Math.min(rawMin, 0) : rawMin;
  const max = includeZero ? Math.max(rawMax, 0) : rawMax;
  const span = max - min || 1;
  const pad = includeZero
    ? Math.max(span * 0.16, Math.abs(max || min) * 0.08, 200)
    : Math.max(span * 0.16, 200);
  return { y0: min - pad, y1: max + pad };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Morph-friendly field blend. Null on the target stays null — do not keep
 * the previous zoom’s first/last nets in empty day/month slots.
 */
export function lerpNullable(
  a: number | null,
  b: number | null,
  t: number,
): number | null {
  if (t >= 1) return b;
  if (t <= 0) return a;
  if (b == null) return null;
  if (a == null) return b;
  return lerp(a, b, t);
}

/** Finite numbers only — drop NaN / ±Infinity before domain or paths. */
export function finiteNums(vals: Array<number | null | undefined>): number[] {
  return vals.filter((v): v is number => v != null && Number.isFinite(v));
}

/**
 * Resample across a series gap: only interpolate when both ends exist.
 * Otherwise keep the endpoint value only at t≈0 / t≈1 — never bleed a
 * historic sample into the forecast horizon (or vice versa).
 */
function sampleSeriesGap(
  a: number | null,
  b: number | null,
  t: number,
): number | null {
  if (a != null && b != null) return lerp(a, b, t);
  if (t <= 1e-6) return a;
  if (t >= 1 - 1e-6) return b;
  return null;
}

/**
 * Fan half-width from recent statement-month nets.
 * Rule: ±1σ of the last up-to-6 historic monthly leftovers (sample stdev).
 * Not Monte Carlo — just how wiggly recent uploads have been. Flat history
 * falls back to 12% of |mean| so the band stays faintly visible.
 */
export function forecastFanSigma(historicNets: number[], lookback = 6): number {
  const recent = historicNets.slice(-Math.max(1, lookback));
  if (recent.length === 0) return 0;
  const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
  if (recent.length === 1) return Math.max(Math.abs(mean) * 0.12, 200);
  const varSum = recent.reduce((s, v) => s + (v - mean) ** 2, 0);
  const sigma = Math.sqrt(varSum / (recent.length - 1));
  if (sigma < 1) return Math.max(Math.abs(mean) * 0.12, 200);
  return sigma;
}

/** Smooth ease without bounce — year/month/day domain change. */
export function easeOutCubic(t: number): number {
  const p = 1 - t;
  return 1 - p * p * p;
}

export function evenXs(n: number, x0: number, width: number): number[] {
  if (n <= 1) return [x0 + width / 2];
  return Array.from({ length: n }, (_, i) => x0 + (i / (n - 1)) * width);
}

export function resampleSeries(
  values: RibbonSample[],
  n: number,
): RibbonSample[] {
  if (values.length === 0) return [];
  if (values.length === 1 || n <= 1) {
    return Array.from({ length: Math.max(1, n) }, () => values[0]);
  }
  return Array.from({ length: n }, (_, s) => {
    const u = s / (n - 1);
    const f = u * (values.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(values.length - 1, i0 + 1);
    const t = f - i0;
    return {
      historic: sampleSeriesGap(values[i0].historic, values[i1].historic, t),
      forecast: sampleSeriesGap(values[i0].forecast, values[i1].forecast, t),
      forecastLo: sampleSeriesGap(
        values[i0].forecastLo,
        values[i1].forecastLo,
        t,
      ),
      forecastHi: sampleSeriesGap(
        values[i0].forecastHi,
        values[i1].forecastHi,
        t,
      ),
    };
  });
}

export function mixSamples(
  from: RibbonSample[],
  to: RibbonSample[],
  t: number,
): RibbonSample[] {
  const n = Math.max(from.length, to.length);
  const a = resampleSeries(from, n);
  const b = resampleSeries(to, n);
  return a.map((p, i) => ({
    historic: lerpNullable(p.historic, b[i]?.historic ?? null, t),
    forecast: lerpNullable(p.forecast, b[i]?.forecast ?? null, t),
    forecastLo: lerpNullable(p.forecastLo, b[i]?.forecastLo ?? null, t),
    forecastHi: lerpNullable(p.forecastHi, b[i]?.forecastHi ?? null, t),
  }));
}

/** Drop nulls and any point that would walk x backwards or sit on the same x. */
export function forwardPts(pts: Array<Pt | null | undefined>): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const prev = out[out.length - 1];
    if (prev && p.x < prev.x) continue;
    if (prev && p.x === prev.x) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

export function plotSeries(
  values: Array<number | null | undefined>,
  xs: number[],
  yAt: (v: number) => number,
): Pt[] {
  return forwardPts(
    values.map((v, i) =>
      v == null || !Number.isFinite(v) ? null : { x: xs[i]!, y: yAt(v) },
    ),
  );
}

/** Straight left-to-right line — no cubic hooks or loops. */
function polyline(pts: Pt[]): string {
  const fwd = forwardPts(pts);
  if (fwd.length === 0) return "";
  return fwd
    .map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Catmull-style cubic. Control x is clamped to each segment so a gap
 * (payday then a quiet stretch) cannot pull the stroke backwards.
 */
export function smoothLine(pts: Pt[], tension = 0.2): string {
  const fwd = forwardPts(pts);
  if (fwd.length === 0) return "";
  if (fwd.length < 3 || tension <= 0) return polyline(fwd);
  let d = `M ${fwd[0].x.toFixed(1)} ${fwd[0].y.toFixed(1)}`;
  for (let i = 0; i < fwd.length - 1; i++) {
    const p0 = fwd[i - 1] ?? fwd[i];
    const p1 = fwd[i];
    const p2 = fwd[i + 1];
    const p3 = fwd[i + 2] ?? p2;
    const lo = Math.min(p1.x, p2.x);
    const hi = Math.max(p1.x, p2.x);
    const c1x = clamp(p1.x + (p2.x - p0.x) * tension, lo, hi);
    const c1y = p1.y + (p2.y - p0.y) * tension;
    const c2x = clamp(p2.x - (p3.x - p1.x) * tension, lo, hi);
    const c2y = p2.y - (p3.y - p1.y) * tension;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function areaToY(
  pts: Pt[],
  yClose: number,
  line: (pts: Pt[]) => string = smoothLine,
): string {
  if (pts.length === 0) return "";
  const d = line(pts);
  const last = pts[pts.length - 1];
  const first = pts[0];
  return `${d} L ${last.x.toFixed(1)} ${yClose.toFixed(1)} L ${first.x.toFixed(1)} ${yClose.toFixed(1)} Z`;
}

/** Closed ribbon between a high and low path (forecast fan). */
export function areaBetween(hi: Pt[], lo: Pt[]): string {
  if (hi.length === 0 || lo.length === 0) return "";
  if (hi.length === 1 && lo.length === 1) {
    return `M ${hi[0].x.toFixed(1)} ${hi[0].y.toFixed(1)} L ${lo[0].x.toFixed(1)} ${lo[0].y.toFixed(1)} Z`;
  }
  const top = smoothLine(hi);
  const bot = [...lo].reverse();
  let d = top;
  for (let i = 0; i < bot.length; i++) {
    const p = bot[i];
    d += ` L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }
  return `${d} Z`;
}

/** Y on a polyline at x — so a bead can ease along the path. */
export function yAtX(pts: Pt[], x: number): number | null {
  if (pts.length === 0) return null;
  if (x <= pts[0].x) return pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i].x) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = (b.x - a.x) === 0 ? 1 : (x - a.x) / (b.x - a.x);
      return lerp(a.y, b.y, t);
    }
  }
  return pts[pts.length - 1].y;
}
