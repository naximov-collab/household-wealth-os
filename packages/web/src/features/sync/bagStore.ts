/**
 * One helper for every localStorage "bag" — the JSON blobs under `wealth-os-*`
 * keys that the household sync ships between devices. A bag on disk looks like
 * `{ ...body, version, updatedAt, deletedIds? }`; the store that owns it only
 * says how to read the body back and what to write. This file owns the
 * try/catch, the clock, the tombstones, the quota error and the change events,
 * so a new domain needs four lines, not forty.
 */

import { REMOTE_SYNC_EVENT, remoteKeysTouched } from "@/features/sync/syncEvents";
import { nextTombstones, type BagEdit } from "@/features/sync/tombstones";

type JsonObj = Record<string, unknown>;

interface Bag<T> {
  readonly key: string;
  /** Parsed value, or `empty()` when the bag is missing or corrupt. */
  load(): T;
  /** Write with a fresh `updatedAt`. `edit` turns removed ids into tombstones. */
  save(value: T, edit?: BagEdit): void;
  clear(): void;
  /** Run `fn` after another tab or a remote pull rewrote this bag. Returns unsubscribe. */
  onChange(fn: () => void): () => void;
}

interface BagSpec<T> {
  key: string;
  empty: () => T;
  /** Rebuild T from untrusted JSON; return null to fall back to `empty()`. */
  read: (parsed: JsonObj) => T | null;
  /** Fields written beside version/updatedAt (default: T spread as an object). */
  write?: (value: T) => JsonObj;
  /** Keep `deletedIds` tombstones — for bags whose rows carry ids. */
  tombstones?: boolean;
  /** Shown when the browser refuses the write because storage is full. */
  quotaMessage?: string;
  version?: number;
}

const QUOTA_MESSAGE =
  "This browser cannot store that change (storage is full). Clear unused Live data in Settings and try again.";

function isQuotaError(e: unknown): boolean {
  return (
    e instanceof DOMException &&
    (e.name === "QuotaExceededError" || e.code === 22)
  );
}

export function defineBag<T>(spec: BagSpec<T>): Bag<T> {
  const {
    key,
    empty,
    read,
    write = (value) => ({ ...(value as unknown as JsonObj) }),
    tombstones = false,
    quotaMessage = QUOTA_MESSAGE,
    version = 1,
  } = spec;

  const load = (): T => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return empty();
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object") return empty();
      return read(parsed as JsonObj) ?? empty();
    } catch {
      return empty();
    }
  };

  const save = (value: T, edit?: BagEdit): void => {
    const body: JsonObj = {
      ...write(value),
      version,
      updatedAt: new Date().toISOString(),
    };
    if (tombstones) {
      body.deletedIds = nextTombstones(localStorage.getItem(key), edit);
    }
    try {
      localStorage.setItem(key, JSON.stringify(body));
    } catch (e) {
      if (isQuotaError(e)) throw new Error(quotaMessage);
      throw e;
    }
  };

  return {
    key,
    load,
    save,
    clear: () => localStorage.removeItem(key),
    onChange: (fn) => onBagsChange([key], fn),
  };
}

/** The common shape: one array of id-carrying rows under `field`, e.g. `{ positions: [...] }`. */
export function listBag<T>(key: string, field: string): Bag<T[]> {
  return defineBag<T[]>({
    key,
    empty: () => [],
    read: (parsed) => (Array.isArray(parsed[field]) ? (parsed[field] as T[]) : null),
    write: (rows) => ({ [field]: rows }),
    tombstones: true,
  });
}

/**
 * Run `fn` when any of `keys` is rewritten by another tab (`storage`) or by a
 * remote pull (`REMOTE_SYNC_EVENT`). Writes from this tab do not fire — the
 * caller already holds that value. `fn` receives the keys that changed, or
 * null when the event did not say (treat as "all").
 */
export function onBagsChange(
  keys: string[],
  fn: (changed: string[] | null) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === null) fn(null);
    else if (keys.includes(e.key)) fn([e.key]);
  };
  const onRemote = (e: Event) => {
    if (!remoteKeysTouched(e, ...keys)) return;
    fn((e as CustomEvent<{ keys?: string[] }>).detail?.keys ?? null);
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(REMOTE_SYNC_EVENT, onRemote);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(REMOTE_SYNC_EVENT, onRemote);
  };
}
