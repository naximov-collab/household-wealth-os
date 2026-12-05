/**
 * Scout maths — lens ranks, "fits our book" score, watch-condition checks.
 * Pure functions over snapshots; no I/O. Educational, not advice.
 */

import { watchConditionPlain } from "./householdCopy.js";
import {
  closesOf,
  range52w,
  rsi,
  trendVsMas,
  type DailyBar,
} from "./tape.js";
import type { LookthroughFund } from "./lookthrough.js";

export type ScoutLensId =
  | "quality-growth"
  | "fallen-angel"
  | "momentum"
  | "coverage-gap"
  | "thematic"
  | "smart-money"
  | "insider"
  | "event"
  | "technical";

export type ScoutSnapshot = {
  symbol: string;
  name: string;
  /** Sector / theme tags for coverage and thematic lenses. */
  tags: string[];
  /**
   * 0–1 growth proxy when it was measured. Null when missing.
   * On SEC Frames this number is one period of turnover, not a change in revenue.
   */
  growth: number | null;
  /** 0–1 quality proxy when a margin or cash-flow ratio was measured. Null when missing. */
  quality: number | null;
  /** Distance below 52-week high, 0 = at high, 0.4 = 40% below. */
  drawdownFromHigh: number;
  /** Latest RSI 0–100; null if unknown. */
  rsi: number | null;
  /** 6–12m relative strength vs book, higher = stronger. */
  momentum: number;
  /** True when the name overlaps a held cluster (TSLA/NVDA-like). */
  overlapsBookCluster: boolean;
  /** True when the sector/theme is light vs a global tracker. */
  fillsCoverageGap: boolean;
  /** HL-tradeable and PAD-safe (no leverage / inverse). */
  buyable: boolean;
  /** Index / adjacency sets this name belongs to (S&P 500, FTSE 350, …). */
  sets?: string[];
  /** Max weight across trusted trusts (SMT/EWI); 0 if absent. */
  trustedTrustWeight?: number;
  /** Parent trust tickers that hold this name (e.g. SMT.L). */
  trustedTrustParents?: string[];
  /** Max portfolio weight across followed 13F managers; 0 if absent. */
  smartMoneyWeight?: number;
  /** Short labels for 13F managers that hold this name (e.g. Berkshire). */
  smartMoneyManagers?: string[];
  /** 0–1 open-market Form 4 purchase score; 0 if absent. */
  insiderScore?: number;
  /** Distinct Form 4 buyers (open-market P) in the window. */
  insiderBuyerCount?: number;
  /** True when ≥2 insiders bought in the window. */
  insiderCluster?: boolean;
  /** Days until the next corporate event (earnings / inclusion / spin / IPO). */
  eventDaysUntil?: number | null;
  /** Short event label for Scout reasons. */
  eventLabel?: string;
  /** Event kind for the event lens. */
  eventKind?: string;
  /** 0–1 fund_val opportunity vs own history when known. */
  fundValScore?: number | null;
  /** Where quality / growth came from — filings vs a study seed. */
  fundamentalsSource?: "frames" | "seed";
  /** Latest close in quote currency when the tape overlay has run. */
  lastClose?: number | null;
  /**
   * Close in the top of the session range. Present only when last night’s
   * tape published the participation fact. Never a guessed fraction.
   */
  rangePosition?: number | null;
  /** Session volume divided by the prior 20-session median. Same fact. */
  volumeVsMedian?: number | null;
  /**
   * Last 10 sessions’ average range versus the prior 60-session median.
   * Present only when that quiet-range fact was published.
   */
  tightRange?: number | null;
  /**
   * Sum of real signal contributions published by the desktop job.
   * Absent when no signal passed.
   */
  signalScore?: number | null;
  /** Form 4 file date when a fresh open-market buy was published. */
  form4FileDate?: string | null;
  form4BuyerCount?: number | null;
  form4PurchaseCount?: number | null;
  /** Last overlay / bar day (YYYY-MM-DD) or publish ISO when known. */
  tapeUpdatedAt?: string | null;
  /** Household-chart position vs the 50-day average, when those bars were read. */
  aboveMa50?: boolean | null;
  /** Household-chart position vs the 200-day average, when those bars were read. */
  aboveMa200?: boolean | null;
  /**
   * Set when the holding chart and the Scout tape are not the same series.
   * Null when they agree or one side is unknown.
   */
  tapeSplit?: ScoutTapeSplit | null;
  /**
   * True when RSI / drawdown / 6-month strength came from the nightly
   * overlay or household bars. False when those fields are empty placeholders.
   */
  tapeReady?: boolean;
  /**
   * Constructive weekly read joined from the published scan.
   * Absent when the name has no turn, rebound, rising RSI, or flag.
   */
  weeklyTechnical?: {
    kind: string;
    signalScore: number;
  } | null;
};

/** Holding chart vs Scout tape, only when both sides are known and they differ. */
export type ScoutTapeSplit = {
  holdingRsi: number | null;
  scoutRsi: number | null;
  holdingDay: string | null;
  scoutDay: string | null;
};

export type ScoutCandidate = ScoutSnapshot & {
  lensScores: Partial<Record<ScoutLensId, number>>;
  /** 0–100 blended fit for the active lenses. */
  fitScore: number;
  reasons: string[];
};

export type WatchConditionKind =
  | "rsi-below"
  | "rsi-above"
  | "drawdown-at-least"
  | "price-below"
  | "price-above"
  | "wait-for-earnings"
  | "fund-val-at-least";

export type WatchCondition = {
  kind: WatchConditionKind;
  /** RSI, price, days-until-earnings, or 0–1 drawdown / fund_val score. */
  value: number;
};

export type WatchEvalInput = {
  symbol: string;
  rsi: number | null;
  drawdownFromHigh: number | null;
  /** Latest price when known (same units as price-below / price-above). */
  price?: number | null;
  /** Days until the next earnings print; 0 = today. */
  earningsDaysUntil?: number | null;
  /** 0–1 fund_val opportunity vs own history. */
  fundValScore?: number | null;
  conditions: WatchCondition[];
};

export type WatchEvalResult = {
  symbol: string;
  ready: boolean;
  met: WatchCondition[];
  pending: WatchCondition[];
};

const LENS_WEIGHT: Record<ScoutLensId, number> = {
  "quality-growth": 1,
  "fallen-angel": 1.15,
  momentum: 0.85,
  "coverage-gap": 1,
  thematic: 0.75,
  "smart-money": 1.05,
  insider: 1.1,
  event: 1.0,
  technical: 1.1,
};

/** A published weekly signal of this size is a full mark on the technical lens. */
const TECHNICAL_FULL_MARK = 0.12;

const TECHNICAL_KINDS = new Set(["turned", "rebound", "divergence", "flag"]);

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}

/** A finite number was measured. Null and non-numbers were not. 0 and 0.5 both count. */
function measured01(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return clamp01(value);
}

function pctMarks(x: number): string {
  return String(Math.round(clamp01(x) * 100));
}

/** True when tape fields are from bars / the overlay, not a mid-pack fill. */
export function snapshotHasTape(
  s: Pick<ScoutSnapshot, "rsi" | "tapeReady">,
): boolean {
  if (s.tapeReady === false) return false;
  if (s.tapeReady === true) return true;
  return s.rsi != null;
}

/**
 * Score one lens for a snapshot (0–1).
 * Null when the lens has nothing measured to add — that lens then adds no weight.
 */
export function scoreLens(lens: ScoutLensId, s: ScoutSnapshot): number | null {
  const quality = measured01(s.quality);
  const growth = measured01(s.growth);
  switch (lens) {
    case "quality-growth": {
      if (quality == null && growth == null) return null;
      let weight = 0;
      let sum = 0;
      if (quality != null) {
        sum += 0.55 * quality;
        weight += 0.55;
      }
      if (growth != null) {
        sum += 0.45 * growth;
        weight += 0.45;
      }
      return weight > 0 ? clamp01(sum / weight) : null;
    }
    case "fallen-angel": {
      if (!snapshotHasTape(s)) {
        if (quality == null) return null;
        return clamp01(0.15 * quality);
      }
      const washed = s.rsi != null ? clamp01((40 - s.rsi) / 25) : 0;
      const dd = clamp01((s.drawdownFromHigh - 0.25) / 0.35);
      const tape = 0.35 * dd + 0.2 * washed;
      if (quality == null) return clamp01(tape);
      return clamp01(0.45 * quality + tape);
    }
    case "momentum":
      if (!snapshotHasTape(s)) return null;
      return clamp01(s.momentum);
    case "coverage-gap":
      if (!s.fillsCoverageGap) return null;
      if (quality == null) return 0.55;
      return clamp01(0.55 + 0.45 * quality);
    case "thematic":
      if (s.tags.length === 0) return null;
      if (growth == null) return 0.4;
      return clamp01(0.4 + 0.6 * growth);
    case "smart-money": {
      const trustW = s.trustedTrustWeight ?? 0;
      const f13W = s.smartMoneyWeight ?? 0;
      const w = Math.max(trustW, f13W);
      if (w <= 0) return null;
      // Top trust / 13F weights (~8–9%) sit near 1; thin stubs stay mid-pack.
      const size = clamp01(w / 0.08);
      const overlap =
        (s.smartMoneyManagers?.length ?? 0) >= 2
          ? 0.12
          : (s.smartMoneyManagers?.length ?? 0) === 1
            ? 0.05
            : 0;
      const qualityTerm = quality == null ? 0 : 0.12 * quality;
      return clamp01(0.32 + 0.48 * size + qualityTerm + overlap);
    }
    case "insider": {
      const sc = s.insiderScore ?? 0;
      if (sc <= 0) return null;
      const clusterBoost = s.insiderCluster ? 0.15 : 0;
      return clamp01(0.35 * sc + 0.45 * clamp01(sc) + clusterBoost);
    }
    case "technical": {
      const read = s.weeklyTechnical;
      if (!read || !TECHNICAL_KINDS.has(read.kind)) return null;
      if (!Number.isFinite(read.signalScore) || read.signalScore <= 0) return null;
      return clamp01(read.signalScore / TECHNICAL_FULL_MARK);
    }
    case "event": {
      const days = s.eventDaysUntil;
      if (days == null || days < 0) return null;
      // Sooner events score higher; inclusions / spins slightly above guidance.
      const soon = clamp01(1 - days / 30);
      const kindBoost =
        s.eventKind === "index-inclusion" || s.eventKind === "spin-off"
          ? 0.12
          : s.eventKind === "ipo"
            ? 0.08
            : 0.04;
      const qualityTerm = quality == null ? 0 : 0.1 * quality;
      return clamp01(0.35 + 0.45 * soon + kindBoost + qualityTerm);
    }
    default:
      return 0;
  }
}

function qualityGrowthReason(s: ScoutSnapshot): string | null {
  const quality = measured01(s.quality);
  const growth = measured01(s.growth);
  if (quality == null && growth == null) return null;
  const frames = s.fundamentalsSource === "frames";
  const bits: string[] = [];
  if (quality != null) {
    bits.push(
      frames
        ? `Quality ${pctMarks(quality)} from the margin or cash-flow ratio`
        : `Quality ${pctMarks(quality)}`,
    );
  }
  if (growth != null) {
    bits.push(
      frames
        ? `turnover ${pctMarks(growth)} — revenue divided by assets for that period`
        : `growth ${pctMarks(growth)}`,
    );
  }
  bits.push(
    s.fundamentalsSource === "frames"
      ? scoutFundamentalsLabel("frames")
      : scoutFundamentalsLabel("seed"),
  );
  return bits.join(" · ");
}

function lensReason(lens: ScoutLensId, s: ScoutSnapshot, score: number): string | null {
  if (lens === "quality-growth") return qualityGrowthReason(s);
  if (score < 0.35 && !(lens === "fallen-angel" && measured01(s.quality) == null)) {
    return null;
  }
  switch (lens) {
    case "fallen-angel": {
      if (!snapshotHasTape(s)) return null;
      if (score <= 0) return null;
      const tape = `~${Math.round(s.drawdownFromHigh * 100)}% below its year high${
        s.rsi != null ? ` · RSI ${s.rsi.toFixed(0)}` : ""
      }`;
      if (measured01(s.quality) == null) return `Prices ranked this — ${tape}`;
      return `Quality name ${tape}`;
    }
    case "momentum":
      if (!snapshotHasTape(s)) return null;
      return `6-month strength ${pctMarks(s.momentum)}${
        s.rsi != null ? ` · RSI ${s.rsi.toFixed(0)}` : ""
      }`;
    case "coverage-gap":
      return s.fillsCoverageGap
        ? "Helps fill a coverage gap versus a global tracker"
        : null;
    case "thematic":
      return s.tags.length > 0 ? `Theme: ${s.tags.slice(0, 2).join(", ")}` : null;
    case "smart-money": {
      const parents = s.trustedTrustParents ?? [];
      const mgrs = s.smartMoneyManagers ?? [];
      const bits: string[] = [];
      if ((s.trustedTrustWeight ?? 0) > 0 && parents.length > 0) {
        bits.push(
          `trusts ${parents
            .map((p) => p.replace(/\.L$/i, ""))
            .slice(0, 2)
            .join(" · ")}`,
        );
      }
      if ((s.smartMoneyWeight ?? 0) > 0 && mgrs.length > 0) {
        bits.push(`13F ${mgrs.slice(0, 3).join(" · ")}`);
      }
      return bits.length > 0 ? `Smart money (${bits.join("; ")})` : null;
    }
    case "insider": {
      if ((s.insiderScore ?? 0) <= 0) return null;
      if (s.insiderCluster) {
        return `Insider cluster buying (${s.insiderBuyerCount ?? 0} buyers)`;
      }
      return `Open-market insider buying (${s.insiderBuyerCount ?? 1} buyer)`;
    }
    case "technical": {
      const read = s.weeklyTechnical;
      if (!read || !TECHNICAL_KINDS.has(read.kind)) return null;
      if (read.kind === "divergence") return "Daily RSI made a higher low while the price made a lower low";
      if (read.kind === "flag") return "A breakout flag is forming";
      if (read.kind === "rebound") return "Weekly rebound with room under the high";
      return "Weekly turn with room under the high";
    }
    case "event": {
      if (s.eventDaysUntil == null || s.eventDaysUntil < 0) return null;
      const when =
        s.eventDaysUntil === 0
          ? "today"
          : s.eventDaysUntil === 1
            ? "tomorrow"
            : `in ${s.eventDaysUntil} days`;
      return s.eventLabel
        ? `${s.eventLabel} ${when}`
        : `Corporate event ${when}`;
    }
    default:
      return null;
  }
}

/**
 * Score one snapshot for the active lenses. Same 0–100 Fit as the shortlist.
 * Unbuyable names return null unless `requireBuyable` is false (watch rows).
 */
export function scoreScoutCandidate(
  s: ScoutSnapshot,
  lenses: ScoutLensId[],
  opts?: { requireBuyable?: boolean },
): ScoutCandidate | null {
  if ((opts?.requireBuyable ?? true) && !s.buyable) return null;
  const active = lenses.length > 0 ? lenses : (["quality-growth"] as ScoutLensId[]);
  const lensScores: Partial<Record<ScoutLensId, number>> = {};
  let weighted = 0;
  let weightSum = 0;
  const reasons: string[] = [];
  for (const lens of active) {
    const sc = scoreLens(lens, s);
    if (sc == null) continue;
    lensScores[lens] = sc;
    const w = LENS_WEIGHT[lens];
    weighted += sc * w;
    weightSum += w;
    const why = lensReason(lens, s, sc);
    if (why) reasons.push(why);
  }
  if (weightSum <= 0) return null;
  let fit = weighted / weightSum;
  if (s.overlapsBookCluster) {
    fit *= 0.72;
    reasons.push("Overlaps names you already own — sized down in the fit score");
  }
  if (s.fillsCoverageGap) {
    fit = Math.min(1, fit + 0.06);
  }
  if (s.fundValScore != null && s.fundValScore >= 0.6) {
    fit = Math.min(1, fit + 0.05 * s.fundValScore);
    reasons.push(
      `Cheaper vs its own history (${pctMarks(s.fundValScore)})`,
    );
  }
  return {
    ...s,
    lensScores,
    fitScore: Math.round(clamp01(fit) * 100),
    reasons: reasons.slice(0, 3),
  };
}

/**
 * Rank a universe for the active lenses. Unbuyable names are dropped.
 * `fitScore` is 0–100 after cluster and buyability adjustments.
 */
export function rankScoutCandidates(
  universe: ScoutSnapshot[],
  lenses: ScoutLensId[],
  opts?: { shortlistCap?: number },
): ScoutCandidate[] {
  // Default matches core SCOUT_LIST_CAP. This package does not import core.
  const cap = Math.max(1, opts?.shortlistCap ?? 24);
  const out: ScoutCandidate[] = [];
  for (const s of universe) {
    const scored = scoreScoutCandidate(s, lenses);
    if (scored) out.push(scored);
  }
  return out
    .sort((a, b) => b.fitScore - a.fitScore || a.symbol.localeCompare(b.symbol))
    .slice(0, cap);
}

/** Evaluate watch conditions against the latest tape snapshot. */
export function evaluateWatchConditions(input: WatchEvalInput): WatchEvalResult {
  const met: WatchCondition[] = [];
  const pending: WatchCondition[] = [];
  for (const c of input.conditions) {
    const ok = watchConditionMet(c, input);
    (ok ? met : pending).push(c);
  }
  return {
    symbol: input.symbol,
    ready: input.conditions.length > 0 && pending.length === 0,
    met,
    pending,
  };
}

function watchConditionMet(c: WatchCondition, input: WatchEvalInput): boolean {
  switch (c.kind) {
    case "rsi-below":
      return input.rsi != null && input.rsi <= c.value;
    case "rsi-above":
      return input.rsi != null && input.rsi >= c.value;
    case "drawdown-at-least":
      return (
        input.drawdownFromHigh != null && input.drawdownFromHigh >= c.value
      );
    case "price-below":
      return input.price != null && input.price > 0 && input.price <= c.value;
    case "price-above":
      return input.price != null && input.price > 0 && input.price >= c.value;
    case "wait-for-earnings": {
      const days = input.earningsDaysUntil;
      return days != null && days >= 0 && days <= c.value;
    }
    case "fund-val-at-least":
      return input.fundValScore != null && input.fundValScore >= c.value;
    default:
      return false;
  }
}

export function watchConditionLabel(c: WatchCondition): string {
  return watchConditionPlain(c);
}

/** Theme weight 0–1 (weights across a set should sum to ~1). */
export type ThemeWeight = {
  theme: string;
  weight: number;
};

export type CoverageGapRow = {
  theme: string;
  bookWeight: number;
  targetWeight: number;
  /** target − book; positive = underweight vs tracker. */
  gap: number;
};

/** Map raw Scout tags onto coarse themes used for coverage vs a global tracker. */
export function normalizeCoverageTheme(tag: string): string {
  const t = tag.trim().toLowerCase();
  if (
    t === "semis" ||
    t === "ai" ||
    t === "software" ||
    t === "tech" ||
    t === "etf"
  ) {
    return "tech";
  }
  if (t === "healthcare" || t === "health") return "healthcare";
  if (t === "consumer") return "consumer";
  if (t === "defence" || t === "defense") return "defence";
  if (t === "europe") return "europe";
  if (t === "latam" || t === "emerging" || t === "asia") return "emerging";
  if (t === "leverage") return "other";
  return t || "other";
}

/**
 * Illustrative VWRL-like theme mix for education (not the fund's official weights).
 * Used as the Scout coverage baseline until a live look-through feed exists.
 */
export const GLOBAL_TRACKER_THEME_TARGETS: ThemeWeight[] = [
  { theme: "tech", weight: 0.24 },
  { theme: "healthcare", weight: 0.12 },
  { theme: "consumer", weight: 0.14 },
  { theme: "europe", weight: 0.16 },
  { theme: "defence", weight: 0.02 },
  { theme: "emerging", weight: 0.1 },
  { theme: "other", weight: 0.22 },
];

/**
 * Build theme weights from tagged position weights.
 * Each row's weight is split evenly across its tags (after theme normalisation).
 */
export function themeWeightsFromHoldings(
  holdings: Array<{ tags: string[]; weight: number }>,
): ThemeWeight[] {
  const totals = new Map<string, number>();
  let mass = 0;
  for (const h of holdings) {
    const w = Number.isFinite(h.weight) && h.weight > 0 ? h.weight : 0;
    if (w <= 0) continue;
    mass += w;
    const themes = [
      ...new Set(
        (h.tags.length > 0 ? h.tags : ["other"]).map(normalizeCoverageTheme),
      ),
    ];
    const share = w / themes.length;
    for (const theme of themes) {
      totals.set(theme, (totals.get(theme) ?? 0) + share);
    }
  }
  if (mass <= 0) return [];
  return [...totals.entries()]
    .map(([theme, weight]) => ({ theme, weight: weight / mass }))
    .sort((a, b) => b.weight - a.weight || a.theme.localeCompare(b.theme));
}

/** Compare book theme mix to a tracker target; largest underweights first. */
export function coverageGaps(
  book: ThemeWeight[],
  target: ThemeWeight[] = GLOBAL_TRACKER_THEME_TARGETS,
): CoverageGapRow[] {
  const bookMap = new Map(book.map((b) => [b.theme, b.weight]));
  const themes = new Set([
    ...target.map((t) => t.theme),
    ...book.map((b) => b.theme),
  ]);
  const rows: CoverageGapRow[] = [];
  for (const theme of themes) {
    const bookWeight = bookMap.get(theme) ?? 0;
    const targetWeight = target.find((t) => t.theme === theme)?.weight ?? 0;
    rows.push({
      theme,
      bookWeight,
      targetWeight,
      gap: targetWeight - bookWeight,
    });
  }
  return rows.sort(
    (a, b) => b.gap - a.gap || a.theme.localeCompare(b.theme),
  );
}

/** RSI / drawdown / momentum derived from daily bars for Scout snapshots. */
export type ScoutTapeFields = {
  rsi: number | null;
  drawdownFromHigh: number | null;
  momentum: number | null;
  lastClose?: number | null;
  /** Last bar day (YYYY-MM-DD) on the household chart. */
  lastDay?: string | null;
  /** Null until the chart has enough bars. Never a guessed average. */
  above50?: boolean | null;
  above200?: boolean | null;
  /**
   * Close position in that session’s range (0–1). Set only when the
   * participation gate passes. Omitted otherwise — never a mid value.
   */
  rangePosition?: number;
  /** Session volume ÷ prior-20 median. Set only with `rangePosition`. */
  volumeVsMedian?: number;
  /**
   * Last-10 average daily range ÷ prior-60 median. Set only when that
   * ratio is at most 0.6. Omitted otherwise.
   */
  tightRange?: number;
  /**
   * Sum of the real signal contributions for this session. Omitted when
   * no signal passed — never a zero standing in for “we checked”.
   */
  signalScore?: number;
};

/**
 * Bar as stored after a Yahoo read. A missing high, low, or volume stays
 * null (or non-finite) so a filled close is not treated as a real range.
 */
type ScoutBar = [
  string,
  number,
  number | null,
  number | null,
  number,
  number | null,
];

/**
 * Bars before a drawdown is published. Under a year it is the fall from the
 * high since listing (SpaceX listed in June); under ~5 months it stays unknown.
 */
const DRAWDOWN_MIN_BARS = 100;
/** Trading days back for a 6-month change (~126). */
const MOMENTUM_LOOKBACK = 126;
/** Signal bar plus the prior 20 sessions used for the volume median. */
const PARTICIPATION_BARS = 21;
const VOLUME_WINDOW = 20;
/** Close in the top quarter of that session’s high–low range. */
const TOP_OF_RANGE = 0.75;
const RSI_STRETCHED = 65;
const VOLUME_TIMES = 2;
const TIGHT_RECENT = 10;
const TIGHT_PRIOR = 60;
const TIGHT_BARS = TIGHT_RECENT + TIGHT_PRIOR;
/** Last-10 average range at most 60% of the prior-60 median. */
const TIGHT_MAX = 0.6;

function realPositive(n: number | null | undefined): number | null {
  if (n == null || !Number.isFinite(n) || n <= 0) return null;
  return n;
}

/** Fill missing high/low the way the desktop cache used to, for drawdown only. */
function filledDailyBars(bars: readonly ScoutBar[]): DailyBar[] {
  return bars.map((b) => {
    const close = b[4];
    const open = realPositive(b[1]) ?? close;
    const high = realPositive(b[2]) ?? Math.max(open, close);
    const low = realPositive(b[3]) ?? Math.min(open, close);
    const vol =
      b[5] != null && Number.isFinite(b[5]) && b[5] >= 0 ? b[5] : 0;
    return [b[0], open, high, low, close, vol];
  });
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function sessionMatches(
  bars: readonly ScoutBar[],
  sessionDay: string | null | undefined,
): boolean {
  const day = sessionDay?.trim();
  if (!day) return false;
  return bars[bars.length - 1]?.[0] === day;
}

function participationFacts(
  bars: readonly ScoutBar[],
  rsiValue: number | null,
): { rangePosition: number; volumeVsMedian: number } | null {
  if (bars.length < PARTICIPATION_BARS) return null;
  if (rsiValue == null || !Number.isFinite(rsiValue) || rsiValue >= RSI_STRETCHED) {
    return null;
  }
  const window = bars.slice(-PARTICIPATION_BARS);
  const signal = window[window.length - 1]!;
  const high = realPositive(signal[2]);
  const low = realPositive(signal[3]);
  const close = signal[4];
  const vol = realPositive(signal[5]);
  if (high == null || low == null || vol == null || !(close > 0)) return null;
  if (high < low) return null;
  const span = high - low;
  if (!(span > 0)) return null;
  const position = (close - low) / span;
  if (!Number.isFinite(position) || position < TOP_OF_RANGE || position > 1) {
    return null;
  }
  const volumes: number[] = [];
  for (const bar of window.slice(0, VOLUME_WINDOW)) {
    if (realPositive(bar[2]) == null || realPositive(bar[3]) == null) return null;
    const v = realPositive(bar[5]);
    if (v == null) return null;
    volumes.push(v);
  }
  const med = median(volumes);
  if (med == null || !(med > 0) || !Number.isFinite(med)) return null;
  const ratio = vol / med;
  if (!Number.isFinite(ratio) || ratio < VOLUME_TIMES) return null;
  return { rangePosition: position, volumeVsMedian: ratio };
}

function dailyRangeFrac(bar: ScoutBar): number | null {
  const high = realPositive(bar[2]);
  const low = realPositive(bar[3]);
  const close = bar[4];
  if (high == null || low == null || !(close > 0) || high < low) return null;
  const frac = (high - low) / close;
  return Number.isFinite(frac) ? frac : null;
}

function tightRangeFact(bars: readonly ScoutBar[]): number | null {
  if (bars.length < TIGHT_BARS) return null;
  const window = bars.slice(-TIGHT_BARS);
  const fracs: number[] = [];
  for (const bar of window) {
    const frac = dailyRangeFrac(bar);
    if (frac == null) return null;
    fracs.push(frac);
  }
  const med = median(fracs.slice(0, TIGHT_PRIOR));
  if (med == null || !(med > 0) || !Number.isFinite(med)) return null;
  const recent = fracs.slice(TIGHT_PRIOR);
  const avg = recent.reduce((sum, n) => sum + n, 0) / recent.length;
  if (!Number.isFinite(avg)) return null;
  const ratio = avg / med;
  if (!Number.isFinite(ratio) || ratio > TIGHT_MAX) return null;
  return ratio;
}

/**
 * Weakest real pass is 1. Extra volume and a closer-to-the-high close add
 * more, capped, so a strong pass is worth several weak ones.
 */
export function participationContribution(
  volumeVsMedian: number,
  rangePosition: number,
): number {
  const volExtra = Math.min(3, Math.max(0, volumeVsMedian - VOLUME_TIMES));
  const posExtra = Math.min(
    1,
    Math.max(0, (rangePosition - TOP_OF_RANGE) / (1 - TOP_OF_RANGE)),
  );
  return 1 + volExtra + posExtra;
}

/** Weakest quiet pass (ratio 0.6) is 1. A tighter range adds up to 4 more. */
export function tightRangeContribution(ratio: number): number {
  const extra = Math.min(4, Math.max(0, ((TIGHT_MAX - ratio) / TIGHT_MAX) * 4));
  return 1 + extra;
}

function roundTenth(n: number): number {
  return Math.round(n * 10) / 10;
}

export function scoutFundamentalsLabel(
  source?: ScoutSnapshot["fundamentalsSource"] | null,
): string {
  return source === "frames" ? "SEC filings" : "study seed";
}

/**
 * Map OHLCV bars onto Scout tape fields.
 * Drawdown is a fraction below the ~52-week high; momentum is a 0–1 score
 * from ~6-month price change. Short series return unknown — never a mid-pack
 * 15% drawdown or 0.5 momentum.
 */
export function scoutFieldsFromBars(
  bars: readonly ScoutBar[],
  sessionDay?: string | null,
): ScoutTapeFields | null {
  if (bars.length === 0) return null;
  const filled = filledDailyBars(bars);
  const closes = closesOf(filled);
  let drawdownFromHigh: number | null = null;
  if (filled.length >= DRAWDOWN_MIN_BARS) {
    const range = range52w(filled);
    if (range != null) drawdownFromHigh = clamp01(range.pctBelowHigh / 100);
  }
  let momentum: number | null = null;
  if (filled.length >= MOMENTUM_LOOKBACK + 1) {
    const last = filled[filled.length - 1]![4];
    const prev = filled[filled.length - 1 - MOMENTUM_LOOKBACK]![4];
    if (prev > 0) {
      momentum = clamp01(0.5 + (((last - prev) / prev) * 100) / 50);
    }
  }
  const trend = trendVsMas(closes);
  const lastBar = filled[filled.length - 1]!;
  const rsiValue = rsi(closes, 14);
  const out: ScoutTapeFields = {
    rsi: rsiValue,
    drawdownFromHigh,
    momentum,
    lastClose: closes.length > 0 ? closes[closes.length - 1]! : null,
    lastDay: lastBar[0],
    above50: trend.above50,
    above200: trend.above200,
  };
  if (!sessionMatches(bars, sessionDay)) return out;
  const participation = participationFacts(bars, rsiValue);
  const tight = tightRangeFact(bars);
  let contribution = 0;
  if (participation) {
    out.rangePosition = participation.rangePosition;
    out.volumeVsMedian = participation.volumeVsMedian;
    contribution += participationContribution(
      participation.volumeVsMedian,
      participation.rangePosition,
    );
  }
  if (tight != null) {
    out.tightRange = tight;
    contribution += tightRangeContribution(tight);
  }
  if (contribution > 0) out.signalScore = roundTenth(contribution);
  return out;
}

export function applyScoutTape(
  snap: ScoutSnapshot,
  fields: ScoutTapeFields,
): ScoutSnapshot {
  const knownTape =
    fields.rsi != null ||
    fields.drawdownFromHigh != null ||
    fields.momentum != null;
  return {
    ...snap,
    rsi: fields.rsi != null ? fields.rsi : snap.rsi,
    drawdownFromHigh:
      fields.drawdownFromHigh != null
        ? fields.drawdownFromHigh
        : snap.drawdownFromHigh,
    momentum: fields.momentum != null ? fields.momentum : snap.momentum,
    lastClose: fields.lastClose ?? snap.lastClose,
    tapeUpdatedAt: snap.tapeUpdatedAt,
    tapeReady: snap.tapeReady === true || knownTape,
    aboveMa50: fields.above50 !== undefined ? fields.above50 : snap.aboveMa50,
    aboveMa200:
      fields.above200 !== undefined ? fields.above200 : snap.aboveMa200,
  };
}

/** Region / wrapper tags that should not drive the peers-of-book set. */
const PEER_SKIP_TAGS = new Set([
  "us",
  "uk",
  "europe",
  "japan",
  "latam",
  "emerging",
  "asia",
  "etf",
  "leverage",
  "other",
]);

/** Theme tags shared by held names in the Scout universe. */
export function bookPeerTags(
  universe: ScoutSnapshot[],
  heldSymbols: string[],
): string[] {
  const held = new Set(
    heldSymbols.map((s) => s.trim().toUpperCase()).filter(Boolean),
  );
  if (held.size === 0) return [];
  const tags = new Set<string>();
  for (const s of universe) {
    if (!held.has(s.symbol.toUpperCase())) continue;
    for (const raw of s.tags) {
      const t = raw.trim().toLowerCase();
      if (!t || PEER_SKIP_TAGS.has(t)) continue;
      tags.add(t);
    }
  }
  return [...tags].sort();
}

/**
 * Names that share a theme tag with the book but are not already held.
 * Empty when the book has no usable tags in the universe.
 */
export function filterPeersOfBook(
  universe: ScoutSnapshot[],
  heldSymbols: string[],
): ScoutSnapshot[] {
  const held = new Set(
    heldSymbols.map((s) => s.trim().toUpperCase()).filter(Boolean),
  );
  const tags = new Set(bookPeerTags(universe, heldSymbols));
  if (tags.size === 0) return [];
  return universe.filter((s) => {
    if (held.has(s.symbol.toUpperCase())) return false;
    return s.tags.some((raw) => tags.has(raw.trim().toLowerCase()));
  });
}

/**
 * Stamp trusted-trust weights from look-through funds onto matching universe rows.
 * Private / unlisted underlyings are skipped when absent from the universe.
 */
export function applyTrustedTrustOverlay(
  universe: ScoutSnapshot[],
  funds: LookthroughFund[],
): ScoutSnapshot[] {
  const bySym = new Map<
    string,
    { weight: number; parents: Set<string> }
  >();
  for (const fund of funds) {
    const parent = fund.parentTicker.trim().toUpperCase();
    for (const line of fund.lines) {
      const u = line.underlying.trim().toUpperCase();
      if (!u || !Number.isFinite(line.weight) || line.weight <= 0) continue;
      // Skip obvious private placeholders without a Yahoo ticker shape.
      if (u.includes(" ") || u === "SPACE-X" || u === "PSI" || u === "MODERNA") {
        continue;
      }
      const cur = bySym.get(u) ?? { weight: 0, parents: new Set<string>() };
      cur.weight = Math.max(cur.weight, line.weight);
      cur.parents.add(parent);
      bySym.set(u, cur);
    }
  }
  if (bySym.size === 0) return universe;

  return universe.map((s) => {
    const hit = bySym.get(s.symbol.toUpperCase());
    if (!hit) return s;
    return {
      ...s,
      trustedTrustWeight: hit.weight,
      trustedTrustParents: [...hit.parents].sort(),
    };
  });
}

/** Names that appear in trusted-trust look-through (after overlay). */
export function filterTrustedTrustHoldings(
  universe: ScoutSnapshot[],
): ScoutSnapshot[] {
  return universe.filter((s) => (s.trustedTrustWeight ?? 0) > 0);
}

export type SmartMoney13fItem = {
  symbol: string;
  name?: string;
  weight: number;
  managerLabels?: string[];
  managers?: string[];
};

/**
 * Stamp 13F smart-money weights onto matching universe rows.
 * `items` come from `packages/api/data/smart-money.json` (repo script).
 */
export function applySmartMoney13fOverlay(
  universe: ScoutSnapshot[],
  items: SmartMoney13fItem[],
): ScoutSnapshot[] {
  const bySym = new Map<
    string,
    { weight: number; labels: string[] }
  >();
  for (const row of items) {
    const sym = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    if (!sym || !(row.weight > 0)) continue;
    const labels = (row.managerLabels ?? row.managers ?? [])
      .map((x) => String(x).trim())
      .filter(Boolean);
    bySym.set(sym, { weight: row.weight, labels });
  }
  if (bySym.size === 0) return universe;

  return universe.map((s) => {
    const hit = bySym.get(s.symbol.toUpperCase());
    if (!hit) return s;
    return {
      ...s,
      smartMoneyWeight: hit.weight,
      smartMoneyManagers: hit.labels,
    };
  });
}

/** Names held in at least one followed 13F book (after overlay). */
export function filterSmartMoney13fHoldings(
  universe: ScoutSnapshot[],
): ScoutSnapshot[] {
  return universe.filter((s) => (s.smartMoneyWeight ?? 0) > 0);
}

export type InsiderClusterItem = {
  symbol: string;
  score: number;
  buyerCount?: number;
  cluster?: boolean;
};

/** Stamp Form 4 open-market purchase scores onto matching universe rows. */
export function applyInsiderOverlay(
  universe: ScoutSnapshot[],
  items: InsiderClusterItem[],
): ScoutSnapshot[] {
  const bySym = new Map<string, InsiderClusterItem>();
  for (const row of items) {
    const sym = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    if (!sym || !(row.score > 0)) continue;
    bySym.set(sym, row);
  }
  if (bySym.size === 0) return universe;

  return universe.map((s) => {
    const hit = bySym.get(s.symbol.toUpperCase());
    if (!hit) return s;
    return {
      ...s,
      insiderScore: hit.score,
      insiderBuyerCount: hit.buyerCount ?? 0,
      insiderCluster: Boolean(hit.cluster),
    };
  });
}

/** Names with open-market insider buying (after overlay). */
export function filterInsiderHoldings(
  universe: ScoutSnapshot[],
): ScoutSnapshot[] {
  return universe.filter((s) => (s.insiderScore ?? 0) > 0);
}

export type ScoutEventItem = {
  symbol: string;
  kind: string;
  date: string;
  title?: string;
  /** Days until the event from the scoring as-of day. */
  daysUntil: number;
};

/** Stamp the nearest corporate event onto matching universe rows. */
export function applyEventOverlay(
  universe: ScoutSnapshot[],
  items: ScoutEventItem[],
): ScoutSnapshot[] {
  const bySym = new Map<string, ScoutEventItem>();
  for (const row of items) {
    const sym = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    if (!sym || row.daysUntil < 0) continue;
    const prev = bySym.get(sym);
    if (!prev || row.daysUntil < prev.daysUntil) bySym.set(sym, row);
  }
  if (bySym.size === 0) return universe;

  return universe.map((s) => {
    const hit = bySym.get(s.symbol.toUpperCase());
    if (!hit) return s;
    return {
      ...s,
      eventDaysUntil: hit.daysUntil,
      eventKind: hit.kind,
      eventLabel: hit.title?.trim() || hit.kind.replace(/-/g, " "),
    };
  });
}

/** Names with an upcoming corporate event (after overlay). */
export function filterEventHoldings(
  universe: ScoutSnapshot[],
): ScoutSnapshot[] {
  return universe.filter(
    (s) => s.eventDaysUntil != null && s.eventDaysUntil >= 0,
  );
}
