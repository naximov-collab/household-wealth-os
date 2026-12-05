/** M5 Property domain — pure compute. */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

export type PropertyKind = "main_home" | "btl" | "other";

export interface PropertyRecord {
  id: string;
  label: string;
  kind: PropertyKind;
  person: PersonId;
  /** Household ownership share 0–100 */
  ownershipPct: number;
  purchasePrice: number;
  purchaseDate?: string;
  estimatedValue: number;
  valueAsOf: string;
  monthlyRent?: number;
  monthlyCosts?: number;
  /** Optional link to a mortgage liability id */
  linkedLiabilityId?: string;
  notes?: string;
}

export function ownedValue(p: PropertyRecord): number {
  const pct = Math.min(100, Math.max(0, p.ownershipPct)) / 100;
  return round2(p.estimatedValue * pct);
}

/** Gross equity before debt = owned value (mortgage is a separate liability line). */
export function propertyGrossEquity(p: PropertyRecord): number {
  return ownedValue(p);
}

/**
 * LTV = mortgage / property estimated value (full property, not ownership-scaled).
 * Returns null if no mortgage or zero value.
 */
export function propertyLtv(
  estimatedValue: number,
  mortgageBalance: number,
): number | null {
  if (estimatedValue <= 0 || mortgageBalance <= 0) return null;
  return mortgageBalance / estimatedValue;
}

/** Gross yield (rent / value) annualised if rent is monthly. */
export function propertyGrossYield(p: PropertyRecord): number | null {
  if (!p.monthlyRent || p.estimatedValue <= 0) return null;
  return (p.monthlyRent * 12) / p.estimatedValue;
}

export function propertyNetYield(p: PropertyRecord): number | null {
  if (p.estimatedValue <= 0) return null;
  if (p.monthlyRent == null && p.monthlyCosts == null) return null;
  const rent = p.monthlyRent ?? 0;
  const costs = p.monthlyCosts ?? 0;
  return ((rent - costs) * 12) / p.estimatedValue;
}

export function propertyToNetWorthLine(
  p: PropertyRecord,
  asOf: string,
): NetWorthLine {
  const stale =
    p.valueAsOf &&
    daysBetween(p.valueAsOf, asOf) > 400;
  return {
    id: `property-${p.id}`,
    moduleId: "property",
    label: p.label,
    person: p.person,
    assetValue: gbp(ownedValue(p)),
    liabilityValue: gbp(0),
    liquidity: "illiquid",
    asOf,
    confidence: stale ? "stale" : "medium",
  };
}

export function propertiesToNetWorthLines(
  properties: PropertyRecord[],
  asOf: string,
): NetWorthLine[] {
  return properties.map((p) => propertyToNetWorthLine(p, asOf));
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(from + "T00:00:00Z");
  const b = Date.parse(to + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.abs(b - a) / 86_400_000;
}

export function newPropertyId(): string {
  return `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
