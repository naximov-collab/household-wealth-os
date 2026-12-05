/**
 * M2 Equity compensation — Sharesave / EquatePlus style schemes.
 * Pure compute. Educational only — not tax advice.
 */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

export type EquitySchemeType = "sharesave" | "sip" | "other";

export type EquityGrantStatus =
  | "saving"
  | "matured"
  | "exercised"
  | "lapsed"
  | "cancelled";

export interface EquityGrant {
  id: string;
  label: string;
  scheme: EquitySchemeType;
  person: PersonId;
  /** Grant / option start (ISO date) */
  startDate: string;
  /** Maturity / vest date (typically +3y for Sharesave) */
  maturityDate: string;
  /** Option / save price £ per share */
  optionPrice: number;
  /** Current or expected share mark £ (manual or live Yahoo) */
  shareMark: number;
  markAsOf?: string;
  /**
   * Yahoo / market ticker for live marks (e.g. NWG.L, TSLA).
   * When set, UI can refresh shareMark from the market.
   */
  ticker?: string;
  /** Target / option quantity at maturity */
  quantity: number;
  /** Monthly contribution £ (Sharesave savings rate) */
  monthlyContribution?: number;
  /**
   * Sharesave tax-free bonus paid at maturity (EquatePlus “Bonus amount at maturity”).
   * Not part of options market value; tracked for cashflow / notes.
   */
  bonusAtMaturity?: number;
  status: EquityGrantStatus;
  notes?: string;
}

/** Apply live GBP marks keyed by normalised ticker (uppercase). */
export function applyEquityShareMarks(
  grants: EquityGrant[],
  gbpByTicker: Record<string, number>,
  asOfIso: string,
): EquityGrant[] {
  return grants.map((g) => {
    const key = g.ticker?.trim().toUpperCase();
    if (!key) return g;
    const px = gbpByTicker[key];
    if (px == null || !(px > 0) || !Number.isFinite(px)) return g;
    return {
      ...g,
      shareMark: round2(px),
      markAsOf: asOfIso.slice(0, 10),
    };
  });
}

/** Months from start to maturity (approx). */
export function grantDurationMonths(g: EquityGrant): number {
  const a = Date.parse(g.startDate + "T00:00:00Z");
  const b = Date.parse(g.maturityDate + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 36;
  return Math.round((b - a) / (30.44 * 86_400_000));
}

/** Days until maturity (negative if past). */
export function daysToMaturity(g: EquityGrant, asOf: string): number {
  const a = Date.parse(asOf + "T00:00:00Z");
  const b = Date.parse(g.maturityDate + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** Progress 0–1 through the vesting cycle. */
export function vestProgress(g: EquityGrant, asOf: string): number {
  const start = Date.parse(g.startDate + "T00:00:00Z");
  const end = Date.parse(g.maturityDate + "T00:00:00Z");
  const now = Date.parse(asOf + "T00:00:00Z");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  if (now <= start) return 0;
  if (now >= end) return 1;
  return (now - start) / (end - start);
}

/**
 * EquatePlus “Estimated gain”: max(0, mark − option) × qty.
 * (Market value of shares − cost to exercise.)
 */
export function intrinsicValue(g: EquityGrant): number {
  if (g.status === "lapsed" || g.status === "cancelled" || g.status === "exercised") {
    return 0;
  }
  const per = Math.max(0, g.shareMark - g.optionPrice);
  return round2(per * Math.max(0, g.quantity));
}

/**
 * EquatePlus headline options value: qty × current share mark.
 * Matches the large figure on Sharesave plan screens (e.g. 2403 × £7.13).
 */
export function optionsMarketValue(g: EquityGrant): number {
  if (
    g.status === "lapsed" ||
    g.status === "cancelled" ||
    g.status === "exercised"
  ) {
    return 0;
  }
  const q = Math.max(0, g.quantity);
  const mark = Math.max(0, g.shareMark);
  return round2(q * mark);
}

/** Cost to exercise all options at the option/save price. */
export function exerciseCost(g: EquityGrant): number {
  if (
    g.status === "lapsed" ||
    g.status === "cancelled" ||
    g.status === "exercised"
  ) {
    return 0;
  }
  return round2(Math.max(0, g.quantity) * Math.max(0, g.optionPrice));
}

/**
 * Contributions paid to date (approx): monthly × elapsed months of plan.
 * Used only when no live mark is available.
 */
export function contributionsToDate(g: EquityGrant, asOf: string): number {
  if (!g.monthlyContribution || g.monthlyContribution <= 0) return 0;
  const months = grantDurationMonths(g);
  const progress = vestProgress(g, asOf);
  return round2(
    g.monthlyContribution * months * Math.min(1, Math.max(0, progress)),
  );
}

/**
 * Household NW contribution — EquatePlus-aligned:
 * options market value (qty × mark) when a mark exists; else savings to date.
 * Bonus at maturity is cash at maturity, not included in options valuation.
 */
export function equityNetWorthValue(g: EquityGrant, asOf: string): number {
  if (g.status === "lapsed" || g.status === "cancelled") return 0;
  if (g.status === "exercised") return 0; // value moved to markets

  const market = optionsMarketValue(g);
  if (market > 0 && g.shareMark > 0) return market;

  // No mark yet — fall back to savings accumulated
  return contributionsToDate(g, asOf);
}

export function equityGrantToNetWorthLine(
  g: EquityGrant,
  asOf: string,
): NetWorthLine | null {
  const value = equityNetWorthValue(g, asOf);
  if (value <= 0) return null;
  const days = daysToMaturity(g, asOf);
  return {
    id: `equity-${g.id}`,
    moduleId: "equity-comp",
    label: g.label,
    person: g.person,
    assetValue: gbp(value),
    liabilityValue: gbp(0),
    liquidity: days <= 0 && g.status === "matured" ? "weekly" : "locked",
    asOf,
    confidence: g.shareMark > 0 ? "medium" : "low",
  };
}

export function equityGrantsToNetWorthLines(
  grants: EquityGrant[],
  asOf: string,
): NetWorthLine[] {
  return grants
    .map((g) => equityGrantToNetWorthLine(g, asOf))
    .filter((l): l is NetWorthLine => l != null);
}

/** Simple Gantt-friendly segment for UI. */
export interface VestTimelineSegment {
  id: string;
  label: string;
  person: PersonId;
  startDate: string;
  maturityDate: string;
  progress: number;
  daysToMaturity: number;
  status: EquityGrantStatus;
  value: number;
}

export function buildVestTimeline(
  grants: EquityGrant[],
  asOf: string,
): VestTimelineSegment[] {
  return grants
    .filter((g) => g.status !== "cancelled" && g.status !== "exercised")
    .map((g) => ({
      id: g.id,
      label: g.label,
      person: g.person,
      startDate: g.startDate,
      maturityDate: g.maturityDate,
      progress: vestProgress(g, asOf),
      daysToMaturity: daysToMaturity(g, asOf),
      status: g.status,
      value: optionsMarketValue(g) || equityNetWorthValue(g, asOf),
    }))
    .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));
}

export function newEquityGrantId(): string {
  return `eq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Default maturity = start + 3 years (Sharesave). */
export function defaultMaturityFromStart(startDate: string): string {
  const d = new Date(startDate + "T00:00:00Z");
  if (!Number.isFinite(d.getTime())) return startDate;
  d.setUTCFullYear(d.getUTCFullYear() + 3);
  return d.toISOString().slice(0, 10);
}
