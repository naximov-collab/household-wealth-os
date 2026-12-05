/**
 * Bidirectional property ↔ mortgage (liability) links.
 * Property equity UI uses property.linkedLiabilityId; Debts form uses
 * liability.linkedPropertyId. Both sides must stay in sync.
 */

import type { LiabilityRecord } from "./liabilities";
import type { PropertyRecord } from "./property";

/** Mortgage balance for a property (prefer property→debt, else reverse link). */
export function mortgageBalanceForProperty(
  property: PropertyRecord,
  liabilities: LiabilityRecord[],
): number {
  if (property.linkedLiabilityId) {
    const direct = liabilities.find((l) => l.id === property.linkedLiabilityId);
    if (direct) return Math.max(0, direct.balance);
  }
  const reverse = liabilities.find(
    (l) => l.linkedPropertyId === property.id && l.kind === "mortgage",
  );
  return reverse ? Math.max(0, reverse.balance) : 0;
}

/**
 * After upserting a liability: keep property.linkedLiabilityId aligned
 * (and ensure at most one liability points at a given property).
 */
export function syncLinksAfterLiabilityUpsert(
  liability: LiabilityRecord,
  properties: PropertyRecord[],
  liabilities: LiabilityRecord[],
): { properties: PropertyRecord[]; liabilities: LiabilityRecord[] } {
  const nextLiabilities = liabilities.some((x) => x.id === liability.id)
    ? liabilities.map((x) => (x.id === liability.id ? liability : x))
    : [...liabilities, liability];

  // One property ↔ one primary link: other debts must not claim the same property
  const propId = liability.linkedPropertyId;
  const liabilitiesCleared = nextLiabilities.map((l) => {
    if (l.id === liability.id) return l;
    if (propId && l.linkedPropertyId === propId) {
      return { ...l, linkedPropertyId: undefined };
    }
    return l;
  });

  const propertiesSynced = properties.map((p) => {
    // This liability now points at p → set reverse
    if (propId && p.id === propId) {
      return { ...p, linkedLiabilityId: liability.id };
    }
    // This liability no longer points at p but p still points here → clear
    if (p.linkedLiabilityId === liability.id && p.id !== propId) {
      return { ...p, linkedLiabilityId: undefined };
    }
    return p;
  });

  return { properties: propertiesSynced, liabilities: liabilitiesCleared };
}

/**
 * After upserting a property: keep liability.linkedPropertyId aligned.
 */
export function syncLinksAfterPropertyUpsert(
  property: PropertyRecord,
  properties: PropertyRecord[],
  liabilities: LiabilityRecord[],
): { properties: PropertyRecord[]; liabilities: LiabilityRecord[] } {
  const nextProperties = properties.some((x) => x.id === property.id)
    ? properties.map((x) => (x.id === property.id ? property : x))
    : [...properties, property];

  const debtId = property.linkedLiabilityId;

  // Other properties must not share the same mortgage link
  const propertiesCleared = nextProperties.map((p) => {
    if (p.id === property.id) return p;
    if (debtId && p.linkedLiabilityId === debtId) {
      return { ...p, linkedLiabilityId: undefined };
    }
    return p;
  });

  const liabilitiesSynced = liabilities.map((l) => {
    if (debtId && l.id === debtId) {
      return { ...l, linkedPropertyId: property.id };
    }
    if (l.linkedPropertyId === property.id && l.id !== debtId) {
      return { ...l, linkedPropertyId: undefined };
    }
    return l;
  });

  return { properties: propertiesCleared, liabilities: liabilitiesSynced };
}

/** Drop reverse links when a property is removed. */
export function syncLinksAfterPropertyRemove(
  propertyId: string,
  properties: PropertyRecord[],
  liabilities: LiabilityRecord[],
): { properties: PropertyRecord[]; liabilities: LiabilityRecord[] } {
  return {
    properties: properties.filter((p) => p.id !== propertyId),
    liabilities: liabilities.map((l) =>
      l.linkedPropertyId === propertyId
        ? { ...l, linkedPropertyId: undefined }
        : l,
    ),
  };
}

/** Drop reverse links when a liability is removed. */
export function syncLinksAfterLiabilityRemove(
  liabilityId: string,
  properties: PropertyRecord[],
  liabilities: LiabilityRecord[],
): { properties: PropertyRecord[]; liabilities: LiabilityRecord[] } {
  return {
    liabilities: liabilities.filter((l) => l.id !== liabilityId),
    properties: properties.map((p) =>
      p.linkedLiabilityId === liabilityId
        ? { ...p, linkedLiabilityId: undefined }
        : p,
    ),
  };
}

/**
 * Heal one-sided links (e.g. only liability.linkedPropertyId set from Debts).
 * Safe to run on load.
 */
export function reconcilePropertyDebtLinks(
  properties: PropertyRecord[],
  liabilities: LiabilityRecord[],
): { properties: PropertyRecord[]; liabilities: LiabilityRecord[]; changed: boolean } {
  let props = properties.map((p) => ({ ...p }));
  let debts = liabilities.map((l) => ({ ...l }));
  let changed = false;

  // Liability → property
  for (const l of debts) {
    if (!l.linkedPropertyId) continue;
    const p = props.find((x) => x.id === l.linkedPropertyId);
    if (p && p.linkedLiabilityId !== l.id) {
      // Prefer explicit property link if it points elsewhere to a still-existing debt
      if (
        p.linkedLiabilityId &&
        debts.some((d) => d.id === p.linkedLiabilityId)
      ) {
        // Property already linked to another debt — clear liability side to avoid clash
        const idx = debts.findIndex((d) => d.id === l.id);
        if (idx >= 0 && debts[idx].linkedPropertyId) {
          debts[idx] = { ...debts[idx], linkedPropertyId: undefined };
          changed = true;
        }
        continue;
      }
      const pi = props.findIndex((x) => x.id === p.id);
      if (pi >= 0) {
        props[pi] = { ...props[pi], linkedLiabilityId: l.id };
        changed = true;
      }
    }
  }

  // Property → liability
  for (const p of props) {
    if (!p.linkedLiabilityId) continue;
    const l = debts.find((x) => x.id === p.linkedLiabilityId);
    if (l && l.linkedPropertyId !== p.id) {
      const li = debts.findIndex((x) => x.id === l.id);
      if (li >= 0) {
        debts[li] = { ...debts[li], linkedPropertyId: p.id };
        changed = true;
      }
    }
  }

  return { properties: props, liabilities: debts, changed };
}
