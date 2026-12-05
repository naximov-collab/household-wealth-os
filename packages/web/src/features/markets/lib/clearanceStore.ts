import type { ClearanceRecord } from "@investment-tracker/engine";
import { listBag } from "@/features/sync/bagStore";

const CLEARANCES_CHANGED = "wealth-os-clearances-changed";

const clearancesBag = listBag<ClearanceRecord>(
  "wealth-os-clearances-v1",
  "rows",
);

export const loadClearances = clearancesBag.load;

export function saveClearances(rows: ClearanceRecord[]): void {
  clearancesBag.save(rows);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CLEARANCES_CHANGED));
  }
}

export const clearClearancesBag = clearancesBag.clear;

/** Same-tab + cross-tab refresh for open-clearance counts. */
export function onClearancesChange(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const offBag = clearancesBag.onChange(() => fn());
  window.addEventListener(CLEARANCES_CHANGED, fn);
  return () => {
    offBag();
    window.removeEventListener(CLEARANCES_CHANGED, fn);
  };
}

export function newClearanceId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `clr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
