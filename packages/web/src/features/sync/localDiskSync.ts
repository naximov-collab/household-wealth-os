/**
 * Multi-device Live sync.
 *
 * Dev: Vite `/api/local-store` disk file (LAN / Tailscale).
 * Prod: encrypted Cloudflare `/api/household` blob.
 *
 * Design rules (mobile-safe):
 * - Never full-page reload on poll (that wiped forms mid-edit).
 * - Demo/Live mode is per-device — never sync `wealth-os-data-mode`.
 * - After a local edit, pause remote pull so we don't clobber in-flight saves.
 */

import {
  getCloudStore,
  getCloudStoreMeta,
  putCloudStore,
  warmCloudStore,
} from "@/features/sync/householdCloud";
import { notifyRemoteSync } from "@/features/sync/syncEvents";
import {
  appendSaveLog,
  emptyTimings,
  parseSaveLog,
  type SaveLogEntry,
  type SaveTimings,
} from "@/features/sync/saveLog";
import { beginPush, endPush, noteLocalEdit, type PushGateState } from "@/features/sync/pushGate";
import { hookStorageWrites } from "@/features/sync/storageHooks";
import { isCloudSync } from "@/shared/apiBase";
import {
  LIVE_STORAGE_KEYS,
  LOCAL_ONLY_KEYS,
  isSharedKey,
  type DiskStoreFile,
  type DiskSyncStatus,
} from "@/features/sync/syncKeys";
import {
  applyRemoteBags,
  bagsFingerprint,
  canSkipUnchanged,
  unsyncedExtraKeys,
  localNeedsRemoteBags,
  readSyncCursor,
  type SyncCursor,
} from "@/features/sync/syncReconcile";

const META_KEY = "wealth-os-shared-sync-meta-v1";
const CLIENT_ID_KEY = "wealth-os-client-id-v1";
const MODE_KEY = "wealth-os-data-mode";
const DIRTY_KEY = "wealth-os-sync-dirty-v1";
/** Separate from DIRTY_KEY so an older build reading "1" there is unaffected. */
const UNSAVED_SINCE_KEY = "wealth-os-sync-unsaved-since-v1";
/** This device's recent save timings (not shared). */
const SAVE_LOG_KEY = "wealth-os-sync-log-v1";
/** Cloud: quieter idle polls; meta short-circuits when the blob is unchanged. */
const POLL_MS = isCloudSync() ? 45_000 : 8_000;
const CLOUD_PATH = "Cloudflare (encrypted)";
const PUSH_DEBOUNCE_MS = 400;
/**
 * However often the app keeps writing, an edit goes up within this long.
 * Without a cap, a part of the app that writes every few hundred ms kept
 * restarting the 400 ms wait and the save never started.
 */
const PUSH_MAX_WAIT_MS = 2_000;
/**
 * Sections the app writes by itself right after an edit (today's valuation
 * point, weekly coin closes). They wait this long and ride along with the next
 * save instead of starting a second full upload straight after the first.
 */
const BACKGROUND_PUSH_MS = 6_000;
const BACKGROUND_KEYS: ReadonlySet<string> = new Set([
  "wealth-os-valuation-snapshots-v1",
  "wealth-os-crypto-history-v1",
]);
/** After local write, ignore remote pulls for this long (avoids wipe races). */
const QUIET_AFTER_LOCAL_MS = 20_000;

type StatusListener = (s: DiskSyncStatus) => void;

function getClientId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `c-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `c-${Date.now()}`;
  }
}

function readMeta(): SyncCursor {
  try {
    return readSyncCursor(localStorage.getItem(META_KEY));
  } catch {
    return { lastSeenDiskUpdatedAt: null };
  }
}

function writeMeta(meta: SyncCursor) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* ignore */
  }
}

function persistCursor(updatedAt: string | null) {
  writeMeta({
    lastSeenDiskUpdatedAt: updatedAt,
    fingerprint: bagsFingerprint(collectBagsFromLocalStorage()),
  });
}

function storageIo() {
  return {
    getItem: (key: string) => localStorage.getItem(key),
    setItem: (key: string, value: string) => {
      if (nativeSetItem) nativeSetItem(key, value);
      else localStorage.setItem(key, value);
    },
  };
}

let status: DiskSyncStatus = {
  available: false,
  path: null,
  updatedAt: null,
  bagCount: 0,
  lastPushAt: null,
  lastPullAt: null,
  lastError: null,
  origin: typeof window !== "undefined" ? window.location.origin : "",
  multiDevice: false,
  clientId: typeof window !== "undefined" ? getClientId() : "",
  lastClientId: null,
  lastPollAt: null,
  dirty: false,
  unsavedSince: null,
  saveLog: [],
};
/** Shared sections written since the last save started (what a save is for). */
const pendingKeys = new Set<string>();
/** When the oldest change not yet sent was made (performance clock). */
let firstPendingAt: number | null = null;

let gate: PushGateState = { inFlight: false, dirty: false };

const listeners = new Set<StatusListener>();
let started = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let backgroundTimer: ReturnType<typeof setTimeout> | null = null;
/** A background section changed and has not gone up with a save yet. */
let backgroundPending = false;
let _pollTimer: ReturnType<typeof setInterval> | null = null;
let applyingRemote = false;
let quietUntil = 0;
let pushInFlight = false;
const pendingDeletes = new Set<string>();
let nativeSetItem: typeof localStorage.setItem | null = null;
let nativeRemoveItem: typeof localStorage.removeItem | null = null;

function emit() {
  for (const l of listeners) l({ ...status });
}

function isDemoMode(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) === "demo";
  } catch {
    return false;
  }
}

function persistGate() {
  const pending = gate.dirty || gate.inFlight;
  let unsavedSince: string | null = null;
  try {
    const set = (k: string, v: string) =>
      nativeSetItem ? nativeSetItem(k, v) : localStorage.setItem(k, v);
    const remove = (k: string) =>
      nativeRemoveItem ? nativeRemoveItem(k) : localStorage.removeItem(k);
    if (pending) {
      set(DIRTY_KEY, "1");
      unsavedSince = localStorage.getItem(UNSAVED_SINCE_KEY);
      if (!unsavedSince) {
        unsavedSince = new Date().toISOString();
        set(UNSAVED_SINCE_KEY, unsavedSince);
      }
    } else {
      remove(DIRTY_KEY);
      remove(UNSAVED_SINCE_KEY);
    }
  } catch {
    /* ignore */
  }
  status = { ...status, dirty: pending, unsavedSince };
  emit();
}

function restoreDirtyFlag() {
  try {
    if (localStorage.getItem(DIRTY_KEY) === "1") {
      gate = noteLocalEdit(gate);
      persistGate();
    }
  } catch {
    /* ignore */
  }
}

function recordSave(entry: SaveLogEntry) {
  const saveLog = appendSaveLog(status.saveLog, entry);
  status = { ...status, saveLog };
  try {
    const set = nativeSetItem ?? localStorage.setItem.bind(localStorage);
    set(SAVE_LOG_KEY, JSON.stringify(saveLog));
  } catch {
    /* the log is a convenience */
  }
  emit();
}

function markLocalActivity() {
  quietUntil = Date.now() + QUIET_AFTER_LOCAL_MS;
  gate = noteLocalEdit(gate);
  persistGate();
}

function inQuietPeriod(): boolean {
  return Date.now() < quietUntil;
}

export function getDiskSyncStatus(): DiskSyncStatus {
  return { ...status };
}

export function subscribeDiskSync(listener: StatusListener): () => void {
  listeners.add(listener);
  listener({ ...status });
  return () => listeners.delete(listener);
}

function collectBagsFromLocalStorage(): Record<string, string> {
  const bags: Record<string, string> = {};
  for (const key of LIVE_STORAGE_KEYS) {
    try {
      const v = localStorage.getItem(key);
      if (v != null) bags[key] = v;
    } catch {
      /* ignore */
    }
  }
  return bags;
}

function filterSharedBags(
  bags: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(bags)) {
    if (isSharedKey(key)) out[key] = value;
  }
  return out;
}

function applyBagsToLocalStorage(bags: Record<string, string>): number {
  const prev = applyingRemote;
  applyingRemote = true;
  try {
    const { applied, changedKeys } = applyRemoteBags(
      filterSharedBags(bags),
      storageIo(),
    );
    if (applied) notifyRemoteSync(changedKeys);
    return applied;
  } finally {
    applyingRemote = prev;
  }
}

async function readRemoteStore(): Promise<DiskStoreFile> {
  if (isCloudSync()) return getCloudStore();
  const res = await fetch("/api/local-store", {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Disk API HTTP ${res.status}`);
  return (await res.json()) as DiskStoreFile;
}

async function writeRemoteStore(
  bags: Record<string, string>,
  deletedKeys: string[],
  mode: "merge" | "replace",
  timings?: SaveTimings,
): Promise<DiskStoreFile> {
  const clientId = getClientId();
  if (isCloudSync()) {
    return putCloudStore(
      {
        version: 1,
        updatedAt: new Date().toISOString(),
        bags: filterSharedBags(bags),
        lastClientId: clientId,
      },
      deletedKeys,
      timings,
    );
  }
  const res = await fetch("/api/local-store", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bags,
      deletedKeys,
      mode,
      clientId,
    }),
  });
  if (!res.ok) throw new Error(`Push failed HTTP ${res.status}`);
  return (await res.json()) as DiskStoreFile;
}

function remotePath(data: DiskStoreFile): string | null {
  if (isCloudSync()) return CLOUD_PATH;
  return data.path ?? null;
}

function hasPendingPush(): boolean {
  return gate.dirty || pendingDeletes.size > 0 || backgroundPending;
}

export async function checkDiskAvailable(): Promise<boolean> {
  try {
    if (isCloudSync()) {
      const meta = await getCloudStoreMeta();
      status = {
        ...status,
        available: true,
        multiDevice: true,
        path: CLOUD_PATH,
        updatedAt: meta.updatedAt || status.updatedAt,
        lastClientId: meta.lastClientId || status.lastClientId,
        lastError: null,
        origin: window.location.origin,
        clientId: getClientId(),
      };
      emit();
      return true;
    }
    const data = await readRemoteStore();
    status = {
      ...status,
      available: true,
      multiDevice: true,
      path: remotePath(data),
      updatedAt: data.updatedAt || null,
      bagCount: data.bags ? Object.keys(filterSharedBags(data.bags)).length : 0,
      lastClientId: data.lastClientId ?? null,
      lastError: null,
      origin: window.location.origin,
      clientId: getClientId(),
    };
    emit();
    return true;
  } catch (e) {
    status = {
      ...status,
      available: false,
      multiDevice: false,
      lastError: e instanceof Error ? e.message : "Sync API unreachable",
    };
    emit();
    return false;
  }
}

export async function pushToDisk(
  mode: "merge" | "replace" = "merge",
  opts?: { force?: boolean },
): Promise<boolean> {
  if (isDemoMode()) return false;
  if (mode === "merge" && !opts?.force && !hasPendingPush()) return false;
  const attempt = beginPush(gate);
  gate = attempt.next;
  persistGate();
  if (!attempt.ok) return false;
  pushInFlight = true;
  // Background sections written before this point travel with this upload.
  const backgroundAtStart = backgroundPending;
  backgroundPending = false;
  const tStart = performance.now();
  const waitMs = firstPendingAt != null ? Math.round(tStart - firstPendingAt) : 0;
  firstPendingAt = null;
  const sections = [...pendingKeys];
  pendingKeys.clear();
  const timings = emptyTimings();
  const bags = collectBagsFromLocalStorage();
  // Always strip per-device keys from the shared file
  const deletedKeys = [
    ...new Set([
      ...(mode === "merge" ? [...pendingDeletes] : []),
      ...LOCAL_ONLY_KEYS,
    ]),
  ];
  const tPrepared = performance.now();
  try {
    const data = await writeRemoteStore(bags, deletedKeys, mode, timings);
    const tApply = performance.now();
    pendingDeletes.clear();
    const mergedBags = filterSharedBags(data.bags ?? {});
    if (Object.keys(mergedBags).length > 0) {
      applyBagsToLocalStorage(mergedBags);
    }
    persistCursor(data.updatedAt);
    quietUntil = Date.now() + QUIET_AFTER_LOCAL_MS;
    status = {
      ...status,
      available: true,
      multiDevice: true,
      path: remotePath(data) ?? status.path,
      updatedAt: data.updatedAt,
      bagCount: Object.keys(data.bags ?? bags).length,
      lastPushAt: new Date().toISOString(),
      lastClientId: data.lastClientId ?? getClientId(),
      lastError: null,
    };
    const tEnd = performance.now();
    recordSave({
      ...timings,
      at: new Date().toISOString(),
      ok: true,
      totalMs: Math.round(tEnd - tStart),
      prepareMs: Math.round(tPrepared - tStart),
      downloadMs: Math.round(timings.downloadMs),
      encryptMs: Math.round(timings.encryptMs),
      uploadMs: Math.round(timings.uploadMs),
      applyMs: Math.round(tEnd - tApply),
      waitMs,
      sections,
    });
    const done = endPush(gate, true);
    gate = done.next;
    persistGate();
    if (done.retry) queueMicrotask(() => void pushToDisk("merge"));
    return true;
  } catch (e) {
    status = {
      ...status,
      available: false,
      multiDevice: false,
      lastError: e instanceof Error ? e.message : "Push failed",
    };
    if (backgroundAtStart) backgroundPending = true;
    for (const k of sections) pendingKeys.add(k);
    firstPendingAt ??= tStart;
    recordSave({
      ...timings,
      at: new Date().toISOString(),
      ok: false,
      totalMs: Math.round(performance.now() - tStart),
      prepareMs: Math.round(tPrepared - tStart),
      downloadMs: Math.round(timings.downloadMs),
      encryptMs: Math.round(timings.encryptMs),
      uploadMs: Math.round(timings.uploadMs),
      applyMs: 0,
      waitMs,
      sections,
      error: e instanceof Error ? e.message : "Push failed",
    });
    const done = endPush(gate, false);
    gate = done.next;
    persistGate();
    if (done.retry) {
      window.setTimeout(() => void pushToDisk("merge"), 2_000);
    }
    return false;
  } finally {
    pushInFlight = false;
  }
}

export async function pullFromDisk(
  _mode: "merge" | "replace" = "replace",
): Promise<{ ok: boolean; applied: number; changed: boolean }> {
  try {
    const data = await readRemoteStore();
    const bags = filterSharedBags(data.bags ?? {});
    const before = bagsFingerprint(collectBagsFromLocalStorage());
    let applied = 0;
    const changedKeys: string[] = [];

    applyingRemote = true;
    let extraKeys: string[] = [];
    try {
      const localBags = collectBagsFromLocalStorage();
      extraKeys = unsyncedExtraKeys(bags, localBags);
      const result = applyRemoteBags(bags, storageIo());
      applied = result.applied;
      changedKeys.push(...result.changedKeys);
    } finally {
      applyingRemote = false;
    }
    if (extraKeys.length > 0) {
      // Name the sections in the save log, and start the save now: marking the
      // device unsaved without a save left "Saving" up until the minute timer.
      for (const k of extraKeys) pendingKeys.add(k);
      schedulePush();
    }
    // Remote bags never delete local-only keys: a key missing remotely just means
    // the other client hasn't synced it yet. Deletions flow through pendingDeletes
    // on explicit local removes instead, so a stale disk can't erase newer data.

    const after = bagsFingerprint(collectBagsFromLocalStorage());
    const changed = before !== after;

    if (data.updatedAt) persistCursor(data.updatedAt);

    status = {
      ...status,
      available: true,
      multiDevice: true,
      path: remotePath(data) ?? status.path,
      updatedAt: data.updatedAt ?? null,
      bagCount: Object.keys(bags).length,
      lastPullAt: new Date().toISOString(),
      lastClientId: data.lastClientId ?? null,
      lastError: null,
    };
    emit();

    if (changed) {
      notifyRemoteSync(changedKeys);
    }
    return { ok: true, applied, changed };
  } catch (e) {
    status = {
      ...status,
      available: false,
      multiDevice: false,
      lastError: e instanceof Error ? e.message : "Pull failed",
    };
    emit();
    return { ok: false, applied: 0, changed: false };
  }
}

/** A background section changed: send it within a few seconds, or sooner with a save. */
function scheduleBackgroundPush() {
  backgroundPending = true;
  if (backgroundTimer) return;
  backgroundTimer = setTimeout(() => {
    backgroundTimer = null;
    if (!backgroundPending || pushInFlight) {
      if (backgroundPending) scheduleBackgroundPush();
      return;
    }
    gate = noteLocalEdit(gate);
    persistGate();
    void pushToDisk("merge");
  }, BACKGROUND_PUSH_MS);
}

function schedulePush() {
  markLocalActivity();
  const now = performance.now();
  firstPendingAt ??= now;
  if (pushTimer) clearTimeout(pushTimer);
  const left = PUSH_MAX_WAIT_MS - (now - firstPendingAt);
  pushTimer = setTimeout(
    () => {
      pushTimer = null;
      void pushToDisk("merge");
    },
    Math.max(0, Math.min(PUSH_DEBOUNCE_MS, left)),
  );
}

/**
 * Poll shared store. Never full-page reloads (that wiped mobile forms).
 */
async function pollRemote(): Promise<void> {
  if (!status.available || applyingRemote || pushInFlight) return;
  // Do not pull while the user may still be editing / push not settled
  if (inQuietPeriod()) return;

  try {
    // Cloud: cheap meta first — skip full envelope GET+decrypt when idle.
    if (isCloudSync()) {
      const cloudMeta = await getCloudStoreMeta();
      status = {
        ...status,
        lastPollAt: new Date().toISOString(),
        updatedAt: cloudMeta.updatedAt || status.updatedAt,
        lastClientId: cloudMeta.lastClientId || status.lastClientId,
        path: CLOUD_PATH,
      };
      emit();

      if (cloudMeta.empty || !cloudMeta.updatedAt) return;
      if (
        canSkipUnchanged({
          remoteUpdatedAt: cloudMeta.updatedAt,
          cursor: readMeta(),
          localFingerprint: bagsFingerprint(collectBagsFromLocalStorage()),
          pendingPush: hasPendingPush(),
        })
      ) {
        return;
      }
    }

    const data = await readRemoteStore();
    status = {
      ...status,
      lastPollAt: new Date().toISOString(),
      updatedAt: data.updatedAt ?? status.updatedAt,
      bagCount: data.bags
        ? Object.keys(filterSharedBags(data.bags)).length
        : status.bagCount,
      lastClientId: data.lastClientId ?? status.lastClientId,
      path: remotePath(data) ?? status.path,
    };
    emit();

    const remoteTs = data.updatedAt ?? "";
    const bags = filterSharedBags(data.bags ?? {});
    const localBags = collectBagsFromLocalStorage();
    const needsPull = localNeedsRemoteBags(bags, localBags);
    if (needsPull) {
      // Soft pull + React rehydrate event (no location.reload).
      // Own writes still pull when the cloud union has rows this device lost.
      await pullFromDisk("replace");
    } else if (remoteTs) {
      persistCursor(remoteTs);
    }
  } catch {
    /* transient */
  }
}

function installLocalStorageHooks() {
  if (nativeSetItem) return;
  const native = hookStorageWrites(
    localStorage,
    (key) => {
      if (!applyingRemote && isSharedKey(key)) {
        pendingDeletes.delete(key);
        pendingKeys.add(key);
        if (BACKGROUND_KEYS.has(key)) scheduleBackgroundPush();
        else schedulePush();
      }
    },
    (key) => {
      if (!applyingRemote && isSharedKey(key)) {
        pendingDeletes.add(key);
        pendingKeys.add(key);
        schedulePush();
      }
    },
  );
  nativeSetItem = native.setItem;
  nativeRemoveItem = native.removeItem;
}

export async function startLocalDiskSync(): Promise<void> {
  if (started || typeof window === "undefined") return;
  started = true;
  status = {
    ...status,
    origin: window.location.origin,
    clientId: getClientId(),
  };
  emit();

  installLocalStorageHooks();

  // Ensure Demo/Live is always set locally and never left "missing" for disk merge
  try {
    if (localStorage.getItem("wealth-os-data-mode") == null) {
      localStorage.setItem("wealth-os-data-mode", "live");
    }
  } catch {
    /* ignore */
  }

  try {
    status = { ...status, saveLog: parseSaveLog(localStorage.getItem(SAVE_LOG_KEY)) };
  } catch {
    /* empty log */
  }
  restoreDirtyFlag();
  if (gate.dirty) schedulePush();

  async function hydrateFromRemote(): Promise<void> {
    try {
      if (isCloudSync()) {
        const meta = await getCloudStoreMeta();
        if (
          !meta.empty &&
          canSkipUnchanged({
            remoteUpdatedAt: meta.updatedAt,
            cursor: readMeta(),
            localFingerprint: bagsFingerprint(collectBagsFromLocalStorage()),
            pendingPush: hasPendingPush(),
          })
        ) {
          status = {
            ...status,
            available: true,
            path: CLOUD_PATH,
            updatedAt: meta.updatedAt,
            lastClientId: meta.lastClientId || status.lastClientId,
            lastPollAt: new Date().toISOString(),
          };
          emit();
          return;
        }
      }
      const data = await readRemoteStore();
      const diskBags = filterSharedBags(data.bags ?? {});
      const localBags = collectBagsFromLocalStorage();
      const localEmpty = Object.keys(localBags).length === 0;
      const diskEmpty = Object.keys(diskBags).length === 0;

      if (!diskEmpty) {
        const extraKeys = unsyncedExtraKeys(diskBags, localBags);
        for (const k of extraKeys) pendingKeys.add(k);
        const extras = extraKeys.length > 0;
        applyBagsToLocalStorage(diskBags);
        persistCursor(data.updatedAt ?? null);
        status = {
          ...status,
          lastPullAt: new Date().toISOString(),
          bagCount: Object.keys(diskBags).length,
          updatedAt: data.updatedAt,
          path: remotePath(data),
          lastClientId: data.lastClientId ?? null,
        };
        emit();
        if (extras) {
          gate = noteLocalEdit(gate);
          persistGate();
          await pushToDisk("merge");
        }
      } else if (!localEmpty) {
        gate = noteLocalEdit(gate);
        persistGate();
        await pushToDisk("merge");
      }
    } catch {
      /* offline */
    }
  }

  async function connect(): Promise<void> {
    const ok = await checkDiskAvailable();
    if (ok) {
      await hydrateFromRemote();
    } else {
      const retry = async (waitMs: number) => {
        window.setTimeout(async () => {
          const ready = await checkDiskAvailable();
          if (!ready) {
            void retry(Math.min(waitMs * 2, 30_000));
            return;
          }
          await hydrateFromRemote();
          if (hasPendingPush()) void pushToDisk("merge");
        }, waitMs);
      };
      void retry(3_000);
    }
  }

  window.addEventListener("beforeunload", () => {
    if (hasPendingPush()) void pushToDisk("merge");
  });
  window.addEventListener("pagehide", () => {
    if (hasPendingPush()) void pushToDisk("merge");
  });
  window.addEventListener("online", () => {
    void (async () => {
      const ready = await checkDiskAvailable();
      if (ready) {
        await hydrateFromRemote();
        if (hasPendingPush()) void pushToDisk("merge");
      }
    })();
  });

  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (hasPendingPush()) void pushToDisk("merge");
    } else if (document.visibilityState === "visible") {
      window.setTimeout(() => void pollRemote(), 1500);
    }
  });

  _pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") void pollRemote();
  }, POLL_MS);
  void _pollTimer;

  setInterval(() => {
    if (hasPendingPush()) void pushToDisk("merge");
  }, 60_000);

  // Always wait so React mounts the household blob, not an empty subset.
  await connect();
  // Then, off the critical path, load the key and the household copy so the
  // first save on this visit is a single upload.
  if (isCloudSync()) window.setTimeout(() => void warmCloudStore(), 1500);
}
