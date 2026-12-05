/**
 * M4 Crypto — spot holdings, GBP cost basis, simple marks.
 * Pure compute. Educational only.
 */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

export interface CryptoPosition {
  id: string;
  /** e.g. BTC, ETH, SOL */
  asset: string;
  /** Display name optional */
  label?: string;
  quantity: number;
  /** Total GBP cost basis for the stack */
  costGbp: number;
  /** Manual mark GBP per unit (or leave 0 and set marketValueGbp) */
  priceGbp?: number;
  /** Override total market value GBP if not using price × qty */
  marketValueGbp?: number;
  venue?: string;
  person: PersonId;
  markAsOf?: string;
  notes?: string;
}

export function cryptoMarketValue(p: CryptoPosition): number {
  const qty = Number(p.quantity);
  const price = p.priceGbp != null ? Number(p.priceGbp) : NaN;
  const override =
    p.marketValueGbp != null ? Number(p.marketValueGbp) : NaN;

  // Prefer unit price × quantity (supports fractional qty e.g. 0.078 BTC)
  if (Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0) {
    return round2(price * qty);
  }
  // Explicit total mark when no usable unit price (ignore 0 — treat as unset)
  if (Number.isFinite(override) && override > 0) {
    return round2(override);
  }
  // Fallback to cost if no mark
  return round2(Math.max(0, Number(p.costGbp) || 0));
}

export function cryptoUnrealised(p: CryptoPosition): number {
  return round2(cryptoMarketValue(p) - p.costGbp);
}

export function cryptoToNetWorthLine(
  p: CryptoPosition,
  asOf: string,
): NetWorthLine {
  const mv = cryptoMarketValue(p);
  const hasMark =
    (p.priceGbp != null && p.priceGbp > 0) ||
    (p.marketValueGbp != null && p.marketValueGbp > 0);
  return {
    id: `crypto-${p.id}`,
    moduleId: "crypto",
    label: p.label || `${p.asset}${p.venue ? ` · ${p.venue}` : ""}`,
    person: p.person,
    assetValue: gbp(mv),
    liabilityValue: gbp(0),
    liquidity: "daily",
    asOf,
    confidence: hasMark ? "medium" : "low",
  };
}

export function cryptoPositionsToNetWorthLines(
  positions: CryptoPosition[],
  asOf: string,
): NetWorthLine[] {
  return positions
    .filter((p) => p.quantity > 0 || cryptoMarketValue(p) > 0)
    .map((p) => cryptoToNetWorthLine(p, asOf));
}

export function totalCryptoValue(positions: CryptoPosition[]): number {
  return round2(positions.reduce((s, p) => s + cryptoMarketValue(p), 0));
}

export function totalCryptoCost(positions: CryptoPosition[]): number {
  return round2(positions.reduce((s, p) => s + Math.max(0, p.costGbp), 0));
}

export function cryptoAllocation(
  positions: CryptoPosition[],
): Array<{ asset: string; value: number; weight: number }> {
  const byAsset = new Map<string, number>();
  for (const p of positions) {
    const v = cryptoMarketValue(p);
    byAsset.set(p.asset, (byAsset.get(p.asset) ?? 0) + v);
  }
  const sum = [...byAsset.values()].reduce((a, b) => a + b, 0);
  if (sum <= 0) return [];
  return [...byAsset.entries()]
    .map(([asset, value]) => ({
      asset,
      value: round2(value),
      weight: value / sum,
    }))
    .sort((a, b) => b.value - a.value);
}

export function newCryptoPositionId(): string {
  return `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
