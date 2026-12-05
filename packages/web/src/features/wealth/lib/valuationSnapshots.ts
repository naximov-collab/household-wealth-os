/**
 * Monthly valuation marks for ShareSave, Private, Crypto, Property.
 * Live bag only — Demo must never write.
 */

import { currentMonth } from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

export type ValuationDomain = "equity" | "private" | "crypto" | "property";

type ValuationSnapshot = {
  id: string;
  domain: ValuationDomain;
  month: string;
  valueGbp: number;
  updatedAt: string;
};

type ValuationSnapshotBag = {
  version: 1;
  updatedAt: string;
  snapshots: ValuationSnapshot[];
};

function snapshotId(domain: ValuationDomain, month: string): string {
  return `${domain}:${month}`;
}

export const valuationBag = defineBag<ValuationSnapshotBag>({
  key: "wealth-os-valuation-snapshots-v1",
  empty: () => ({ version: 1, updatedAt: new Date().toISOString(), snapshots: [] }),
  read: (p) => {
    const parsed = p as Partial<ValuationSnapshotBag>;
    if (!Array.isArray(parsed.snapshots)) return null;
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      snapshots: parsed.snapshots.filter(
        (s) =>
          s &&
          typeof s.id === "string" &&
          typeof s.domain === "string" &&
          /^\d{4}-\d{2}$/.test(s.month) &&
          Number.isFinite(s.valueGbp),
      ),
    };
  },
});

/** Upsert this calendar month. No-op when value is unchanged. */
export function recordValuationSnapshot(
  domain: ValuationDomain,
  valueGbp: number,
): ValuationSnapshot | null {
  if (!Number.isFinite(valueGbp)) return null;
  const month = currentMonth();
  const id = snapshotId(domain, month);
  const bag = valuationBag.load();
  const prev = bag.snapshots.find((s) => s.id === id);
  if (prev && prev.valueGbp === valueGbp) return prev;
  const now = new Date().toISOString();
  const next: ValuationSnapshot = { id, domain, month, valueGbp, updatedAt: now };
  valuationBag.save({
    version: 1,
    updatedAt: now,
    snapshots: [...bag.snapshots.filter((s) => s.id !== id), next],
  });
  return next;
}

export function snapshotsFor(
  domain: ValuationDomain,
  bag = valuationBag.load(),
): ValuationSnapshot[] {
  return bag.snapshots
    .filter((s) => s.domain === domain)
    .sort((a, b) => a.month.localeCompare(b.month));
}

export type SeedPoint = { month: string; valueGbp: number };

/** Merge book seeds + stored months. Same month: stored (or later seed) wins. */
export function mergeValuationPoints(
  stored: ValuationSnapshot[],
  seeds: SeedPoint[],
  current?: SeedPoint,
): Array<{ month: string; valueGbp: number }> {
  const byMonth = new Map<string, number>();
  for (const s of seeds) {
    if (!/^\d{4}-\d{2}$/.test(s.month) || !Number.isFinite(s.valueGbp)) continue;
    byMonth.set(s.month, (byMonth.get(s.month) ?? 0) + s.valueGbp);
  }
  for (const s of stored) byMonth.set(s.month, s.valueGbp);
  if (current && Number.isFinite(current.valueGbp)) {
    byMonth.set(current.month, current.valueGbp);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, valueGbp]) => ({ month, valueGbp }));
}

