/**
 * fund_val — forward P/E, PEG, growth and FCF margin versus a name's own history.
 * Pure maths over snapshots; educational, not advice.
 */

export type FundValMetricKey =
  | "forwardPe"
  | "pegRatio"
  | "revenueGrowth"
  | "fcfMargin";

export type FundValHistorySeries = {
  /** Older → newer samples for one metric. */
  values: number[];
};

export type FundValHistory = Partial<
  Record<FundValMetricKey, FundValHistorySeries>
>;

export type FundValCurrent = Partial<Record<FundValMetricKey, number | null>>;

export type FundValVsOwn = {
  key: FundValMetricKey;
  current: number;
  /** 0 = lowest in history, 1 = highest. */
  percentile: number;
  sampleSize: number;
  /**
   * For valuation (PE / PEG): cheap | typical | rich.
   * For growth / FCF: soft | typical | strong.
   */
  band: "cheap" | "typical" | "rich" | "soft" | "strong" | "thin";
  /** Short household-facing line. */
  label: string;
};

const VALUATION_KEYS = new Set<FundValMetricKey>(["forwardPe", "pegRatio"]);

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}

/** Empirical percentile of `current` within `history` (inclusive of current). */
export function percentileInHistory(
  current: number,
  history: number[],
): { percentile: number; sampleSize: number } | null {
  const series = history.filter((v) => Number.isFinite(v));
  if (!Number.isFinite(current) || series.length < 3) return null;
  const all = [...series, current].sort((a, b) => a - b);
  const idx = all.findIndex((v) => v >= current);
  const at = idx < 0 ? all.length - 1 : idx;
  const percentile = all.length <= 1 ? 0.5 : at / (all.length - 1);
  return { percentile: clamp01(percentile), sampleSize: series.length };
}

function bandFor(
  key: FundValMetricKey,
  percentile: number,
): FundValVsOwn["band"] {
  if (VALUATION_KEYS.has(key)) {
    if (percentile <= 0.35) return "cheap";
    if (percentile >= 0.7) return "rich";
    return "typical";
  }
  if (percentile <= 0.35) return "soft";
  if (percentile >= 0.7) return "strong";
  return "typical";
}

function labelFor(
  key: FundValMetricKey,
  band: FundValVsOwn["band"],
  percentile: number,
): string {
  const pct = Math.round(percentile * 100);
  if (band === "thin") return "Not enough history yet";
  switch (key) {
    case "forwardPe":
      if (band === "cheap") return `Forward P/E cheaper than ~${100 - pct}% of its own history`;
      if (band === "rich") return `Forward P/E richer than ~${pct}% of its own history`;
      return "Forward P/E near its own typical range";
    case "pegRatio":
      if (band === "cheap") return `PEG cheaper than ~${100 - pct}% of its own history`;
      if (band === "rich") return `PEG richer than ~${pct}% of its own history`;
      return "PEG near its own typical range";
    case "revenueGrowth":
      if (band === "strong") return `Growth stronger than ~${pct}% of its own history`;
      if (band === "soft") return `Growth softer than ~${100 - pct}% of its own history`;
      return "Growth near its own typical range";
    case "fcfMargin":
      if (band === "strong") return `FCF margin stronger than ~${pct}% of its own history`;
      if (band === "soft") return `FCF margin softer than ~${100 - pct}% of its own history`;
      return "FCF margin near its own typical range";
    default:
      return "Versus own history";
  }
}

/**
 * Compare current fundamentals to the name's own history.
 * Valuation bands treat low percentiles as "cheap"; growth/FCF treat high as "strong".
 */
export function scoreFundValVsHistory(
  current: FundValCurrent,
  history: FundValHistory,
): FundValVsOwn[] {
  const keys: FundValMetricKey[] = [
    "forwardPe",
    "pegRatio",
    "revenueGrowth",
    "fcfMargin",
  ];
  const out: FundValVsOwn[] = [];
  for (const key of keys) {
    const cur = current[key];
    const series = history[key]?.values ?? [];
    if (cur == null || !Number.isFinite(cur)) continue;
    const hit = percentileInHistory(cur, series);
    if (!hit) {
      out.push({
        key,
        current: cur,
        percentile: 0.5,
        sampleSize: series.length,
        band: "thin",
        label: labelFor(key, "thin", 0.5),
      });
      continue;
    }
    const band = bandFor(key, hit.percentile);
    out.push({
      key,
      current: cur,
      percentile: hit.percentile,
      sampleSize: hit.sampleSize,
      band,
      label: labelFor(key, band, hit.percentile),
    });
  }
  return out;
}

/**
 * Opportunity score 0–1 for Scout / Review: cheaper PE/PEG and stronger
 * growth/FCF versus own history raise the score.
 */
export function fundValOpportunityScore(rows: FundValVsOwn[]): number {
  if (rows.length === 0) return 0;
  let sum = 0;
  let n = 0;
  for (const r of rows) {
    if (r.band === "thin") continue;
    n += 1;
    if (VALUATION_KEYS.has(r.key)) {
      sum += 1 - r.percentile;
    } else {
      sum += r.percentile;
    }
  }
  if (n === 0) return 0;
  return clamp01(sum / n);
}
