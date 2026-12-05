/**
 * Live storage keys shared across devices (disk mirror + backup).
 * Demo/Live mode is intentionally NOT listed — per-device only.
 */

import { mergeBagValue } from "./bagMerge";
import type { SaveLogEntry } from "./saveLog";

export { mergeBagValue } from "./bagMerge";

export const LIVE_STORAGE_KEYS = [
  "hl-portfolio-snapshot-v2",
  "hl-portfolio-snapshot-v1",
  "hl-transaction-history-v1",
  "wealth-os-holding-overrides-v1",
  "wealth-os-market-insights-v1",
  "wealth-os-scout-ui-v1",
  "wealth-os-market-policy-v1",
  "wealth-os-clearances-v1",
  "wealth-os-decision-journal-v1",
  "wealth-os-decision-log-v1",
  "wealth-os-session-alert-dismissals-v1",
  "wealth-os-property-v1",
  "wealth-os-solar-roi-v1",
  "wealth-os-liabilities-v1",
  "wealth-os-equity-v1",
  "wealth-os-private-v1",
  "wealth-os-crypto-v1",
  "wealth-os-crypto-history-v1",
  "wealth-os-cashflow-v1",
  "wealth-os-tax-v1",
  "wealth-os-tax-tracker-v1",
  "wealth-os-banking-v1",
  "wealth-os-categories-v1",
  "wealth-os-valuation-snapshots-v1",
  "wealth-os-sankey-v1",
] as const;

/** Per-browser only — must not travel via shared disk. */
export const LOCAL_ONLY_KEYS = [
  "wealth-os-data-mode",
  "wealth-os-activity-v1",
  "wealth-os-sankey-ui-v1",
  // Retired layout switch (0.15.0): still stripped from the shared file.
  "wealth-os-layout-v2",
] as const;

export type DiskStoreFile = {
  version: 1;
  updatedAt: string;
  path?: string;
  bags: Record<string, string>;
  lastClientId?: string;
  empty?: boolean;
};

export type DiskSyncStatus = {
  available: boolean;
  path: string | null;
  updatedAt: string | null;
  bagCount: number;
  lastPushAt: string | null;
  lastPullAt: string | null;
  lastError: string | null;
  origin: string;
  multiDevice: boolean;
  clientId: string;
  lastClientId: string | null;
  lastPollAt: string | null;
  /** Local edits not yet confirmed on the household store. */
  dirty: boolean;
  /**
   * When this device first had changes the household store has not confirmed
   * (ISO). Kept across visits, so a save that keeps failing is noticed even
   * when each visit is short. Null once a save succeeds.
   */
  unsavedSince: string | null;
  /** Recent saves from this device, newest first (Settings, Shared Live sync). */
  saveLog: SaveLogEntry[];
};

export function isSharedKey(key: string): boolean {
  return (LIVE_STORAGE_KEYS as readonly string[]).includes(key);
}

/** Per-key merge: list bags union by id; other bags stay newer-wins. */
export function mergeSharedBags(
  remote: Record<string, string>,
  local: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const keys = new Set([...Object.keys(remote), ...Object.keys(local)]);
  for (const key of keys) {
    if (!isSharedKey(key)) continue;
    const remoteVal = remote[key];
    const localVal = local[key];
    if (remoteVal != null && localVal != null) {
      out[key] = mergeBagValue(key, remoteVal, localVal);
    } else if (localVal != null) {
      out[key] = localVal;
    } else if (remoteVal != null) {
      out[key] = remoteVal;
    }
  }
  return out;
}
