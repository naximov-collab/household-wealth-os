/**
 * Edit / delete forecast planned items from a month onward (split series).
 */

import {
  isScheduledItem,
  itemActiveInMonth,
  newCashflowItemId,
  plannedStartMonth,
  type CashflowItem,
} from "./cashflow";
import { isBankRecurringItem } from "./recurringCashflow";

export type PlannedMutateResult = {
  items: CashflowItem[];
  changed: boolean;
  removedIds: string[];
  addedIds: string[];
};

function replaceAt(
  items: CashflowItem[],
  id: string,
  next: CashflowItem,
): CashflowItem[] {
  return items.map((x) => (x.id === id ? next : x));
}

function removeAt(items: CashflowItem[], id: string): CashflowItem[] {
  return items.filter((x) => x.id !== id);
}

function needsSplit(item: CashflowItem, fromMonth: string): boolean {
  if (item.cadence === "once") return false;
  return fromMonth > plannedStartMonth(item);
}

/** Forecast lines editable from calendar / planned lists (not bank statement rows). */
export function isEditableForecastItem(item: CashflowItem): boolean {
  return isScheduledItem(item) || isBankRecurringItem(item);
}

/**
 * Delete a forecast item. Once = remove. Recurring = truncate from `fromMonth`
 * (exclusive) or remove entirely when `fromMonth` is the series start.
 */
export function deletePlannedItemFromMonth(
  items: CashflowItem[],
  itemId: string,
  fromMonth: string,
): PlannedMutateResult {
  const empty: PlannedMutateResult = {
    items,
    changed: false,
    removedIds: [],
    addedIds: [],
  };
  if (!/^\d{4}-\d{2}$/.test(fromMonth)) return empty;

  const idx = items.findIndex((x) => x.id === itemId);
  if (idx < 0) return empty;
  const item = items[idx]!;

  if (item.cadence === "once") {
    return {
      items: removeAt(items, itemId),
      changed: true,
      removedIds: [itemId],
      addedIds: [],
    };
  }

  if (!needsSplit(item, fromMonth)) {
    return {
      items: removeAt(items, itemId),
      changed: true,
      removedIds: [itemId],
      addedIds: [],
    };
  }

  const next = replaceAt(items, itemId, { ...item, endsBefore: fromMonth });
  return {
    items: next,
    changed: true,
    removedIds: [],
    addedIds: [],
  };
}

/**
 * Edit a forecast item from `fromMonth` onward. Once = in-place. Recurring =
 * split when editing after the series start; past months keep the old item.
 */
export function editPlannedItemFromMonth(
  items: CashflowItem[],
  itemId: string,
  fromMonth: string,
  updated: CashflowItem,
): PlannedMutateResult {
  const empty: PlannedMutateResult = {
    items,
    changed: false,
    removedIds: [],
    addedIds: [],
  };
  if (!/^\d{4}-\d{2}$/.test(fromMonth)) return empty;

  const idx = items.findIndex((x) => x.id === itemId);
  if (idx < 0) return empty;
  const item = items[idx]!;

  const merged: CashflowItem = {
    ...updated,
    id: itemId,
    supersededMonths: updated.supersededMonths ?? item.supersededMonths,
  };

  if (!needsSplit(item, fromMonth)) {
    const patched = {
      ...merged,
      endsBefore: item.endsBefore,
      effectiveFrom: item.effectiveFrom,
    };
    const next = replaceAt(items, itemId, patched);
    const changed = JSON.stringify(item) !== JSON.stringify(patched);
    return {
      items: next,
      changed,
      removedIds: [],
      addedIds: [],
    };
  }

  const tailId = newCashflowItemId();
  const head: CashflowItem = { ...item, endsBefore: fromMonth };
  const tail: CashflowItem = {
    ...merged,
    id: tailId,
    endsBefore: item.endsBefore,
    effectiveFrom: fromMonth,
    supersededMonths: undefined,
    whenMonth:
      merged.cadence === "monthly" && isScheduledItem(merged)
        ? fromMonth
        : merged.whenMonth,
  };

  const next = [...items];
  next[idx] = head;
  next.push(tail);
  return {
    items: next,
    changed: true,
    removedIds: [],
    addedIds: [tailId],
  };
}

/** True when the item still projects in or after `month`. */
export function plannedItemVisibleFrom(
  item: CashflowItem,
  month: string,
): boolean {
  if (!isEditableForecastItem(item)) return false;
  if (!itemActiveInMonth(item, month)) return false;
  if (item.supersededMonths?.includes(month)) return false;
  return true;
}
