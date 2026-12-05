/**
 * Shared-disk reconcile helpers — apply a remote bag map, detect a subset
 * local cache, and decide whether a meta cursor is enough to skip a GET.
 *
 * A matching `updatedAt` alone is not enough: a client can push a merge
 * (cloud has the union) while local still holds an empty/stale bag, then
 * skip the next pull because `lastClientId` is this device.
 */

import { isSharedKey, mergeBagValue } from "@/features/sync/syncKeys";

type StorageIO = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

export type SyncCursor = {
  lastSeenDiskUpdatedAt: string | null;
  fingerprint?: string;
};

function hashStr(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Stable fingerprint of the shared bags currently on this device. */
export function bagsFingerprint(bags: Record<string, string>): string {
  const keys = Object.keys(bags).filter(isSharedKey).sort();
  return keys
    .map((k) => `${k}:${bags[k]?.length ?? 0}:${hashStr(bags[k] ?? "")}`)
    .join("|");
}

export function readSyncCursor(raw: string | null | undefined): SyncCursor {
  if (!raw) return { lastSeenDiskUpdatedAt: null };
  try {
    const p = JSON.parse(raw) as SyncCursor;
    return {
      lastSeenDiskUpdatedAt: p.lastSeenDiskUpdatedAt ?? null,
      fingerprint: typeof p.fingerprint === "string" ? p.fingerprint : undefined,
    };
  } catch {
    return { lastSeenDiskUpdatedAt: null };
  }
}

/** Remote would change local — missing key or merge adds/keeps rows local lacks. */
export function localNeedsRemoteBags(
  remote: Record<string, string>,
  local: Record<string, string>,
): boolean {
  for (const [key, value] of Object.entries(remote)) {
    if (!isSharedKey(key)) continue;
    const current = local[key];
    if (current == null) return true;
    if (current === value) continue;
    if (mergeBagValue(key, value, current) !== current) return true;
  }
  return false;
}

/** Sections where local has rows or values the remote map does not yet include. */
export function unsyncedExtraKeys(
  remote: Record<string, string>,
  local: Record<string, string>,
): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(local)) {
    if (!isSharedKey(key)) continue;
    const disk = remote[key];
    if (disk == null || (disk !== value && mergeBagValue(key, disk, value) !== disk)) out.push(key);
  }
  return out;
}

/** Local has rows or keys the remote map does not yet include. */
export function localHasUnsyncedExtras(
  remote: Record<string, string>,
  local: Record<string, string>,
): boolean {
  return unsyncedExtraKeys(remote, local).length > 0;
}

/**
 * Skip a blob GET only when the cursor matches *and* local still hashes to
 * the bags we last applied. Missing fingerprint (old clients) always fetches
 * so a leftover cursor cannot hide an empty watchlist.
 */
export function canSkipUnchanged(args: {
  remoteUpdatedAt: string;
  cursor: SyncCursor;
  localFingerprint: string;
  pendingPush: boolean;
}): boolean {
  if (args.pendingPush) return false;
  if (!args.remoteUpdatedAt) return false;
  if (args.remoteUpdatedAt !== (args.cursor.lastSeenDiskUpdatedAt ?? "")) {
    return false;
  }
  if (!args.cursor.fingerprint) return false;
  return args.localFingerprint === args.cursor.fingerprint;
}

/** Merge each remote bag into local; returns keys that actually changed. */
export function applyRemoteBags(
  bags: Record<string, string>,
  io: StorageIO,
): { applied: number; changedKeys: string[] } {
  const changedKeys: string[] = [];
  for (const [key, value] of Object.entries(bags)) {
    if (!isSharedKey(key)) continue;
    const current = io.getItem(key);
    if (current === value) continue;
    const merged = current ? mergeBagValue(key, value, current) : value;
    if (current === merged) continue;
    io.setItem(key, merged);
    changedKeys.push(key);
  }
  return { applied: changedKeys.length, changedKeys };
}
