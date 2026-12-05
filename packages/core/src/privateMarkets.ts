/**
 * M3 Private markets — Crowdcube-style illiquid holdings.
 * Marks are honest: cost default, stale flags, concentration vs liquid NW.
 */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

export type PrivatePlatform = "crowdcube" | "seedrs" | "other";

export interface PrivateHolding {
  id: string;
  company: string;
  platform: PrivatePlatform;
  person: PersonId;
  /** Number of shares / units held (optional for legacy records). */
  quantity?: number;
  /** Total cost £ */
  cost: number;
  /**
   * Manual mark £ (total book value). If omitted / 0, cost is used.
   */
  mark?: number;
  markAsOf?: string;
  shareClass?: string;
  lastRoundNote?: string;
  /** Optional haircut 0–1 applied to mark (family policy). */
  haircutPct?: number;
  notes?: string;
}

/** Implied £ per share from total cost (or mark) when quantity is known. */
export function costPerShare(h: PrivateHolding): number | null {
  if (h.quantity == null || h.quantity <= 0) return null;
  return round2(h.cost / h.quantity);
}

export function markPerShare(h: PrivateHolding): number | null {
  if (h.quantity == null || h.quantity <= 0) return null;
  return round2(effectiveMark(h) / h.quantity);
}

const STALE_DAYS = 365;

export function effectiveMark(h: PrivateHolding): number {
  const raw = h.mark != null && h.mark > 0 ? h.mark : h.cost;
  const haircut = h.haircutPct != null ? Math.min(1, Math.max(0, h.haircutPct)) : 0;
  return round2(raw * (1 - haircut));
}

export function unrealisedPnl(h: PrivateHolding): number {
  return round2(effectiveMark(h) - h.cost);
}

export function isMarkStale(h: PrivateHolding, asOf: string): boolean {
  if (!h.markAsOf || h.mark == null || h.mark <= 0) {
    // Cost-only counts as stale after STALE_DAYS from... we don't have buy date; treat cost-only as low confidence not stale
    return false;
  }
  const a = Date.parse(h.markAsOf + "T00:00:00Z");
  const b = Date.parse(asOf + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return (b - a) / 86_400_000 > STALE_DAYS;
}

export function privateHoldingToNetWorthLine(
  h: PrivateHolding,
  asOf: string,
): NetWorthLine {
  const mark = effectiveMark(h);
  const stale = isMarkStale(h, asOf);
  const costOnly = h.mark == null || h.mark <= 0;
  return {
    id: `private-${h.id}`,
    moduleId: "private",
    label: `${h.company}${h.platform === "crowdcube" ? " (Crowdcube)" : ""}`,
    person: h.person,
    assetValue: gbp(mark),
    liabilityValue: gbp(0),
    liquidity: "illiquid",
    asOf,
    confidence: stale ? "stale" : costOnly ? "low" : "medium",
  };
}

export function privateHoldingsToNetWorthLines(
  holdings: PrivateHolding[],
  asOf: string,
): NetWorthLine[] {
  return holdings
    .filter((h) => h.cost > 0 || effectiveMark(h) > 0)
    .map((h) => privateHoldingToNetWorthLine(h, asOf));
}

export function totalPrivateMark(holdings: PrivateHolding[]): number {
  return round2(holdings.reduce((s, h) => s + effectiveMark(h), 0));
}

export function totalPrivateCost(holdings: PrivateHolding[]): number {
  return round2(holdings.reduce((s, h) => s + h.cost, 0));
}

/**
 * Share of liquid NW (markets + cash style). Warn if single name or book exceeds caps.
 */
export function concentrationWarnings(
  holdings: PrivateHolding[],
  liquidNetWorth: number,
  opts?: { bookCap?: number; nameCap?: number },
): string[] {
  const bookCap = opts?.bookCap ?? 0.15;
  const nameCap = opts?.nameCap ?? 0.05;
  const warnings: string[] = [];
  if (liquidNetWorth <= 0) return warnings;

  const book = totalPrivateMark(holdings);
  if (book / liquidNetWorth > bookCap) {
    warnings.push(
      `Private book is ${((book / liquidNetWorth) * 100).toFixed(0)}% of liquid NW (cap ~${(bookCap * 100).toFixed(0)}%).`,
    );
  }
  for (const h of holdings) {
    const m = effectiveMark(h);
    if (m / liquidNetWorth > nameCap) {
      warnings.push(
        `${h.company} is ${((m / liquidNetWorth) * 100).toFixed(0)}% of liquid NW (single-name cap ~${(nameCap * 100).toFixed(0)}%).`,
      );
    }
  }
  return warnings;
}

export function newPrivateHoldingId(): string {
  return `pv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export { STALE_DAYS as PRIVATE_MARK_STALE_DAYS };
