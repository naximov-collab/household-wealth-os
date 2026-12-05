import { apiBase } from "@/shared/apiBase";
import {
  decryptHousehold,
  encryptHousehold,
  importHouseholdDek,
  type HouseholdEnvelope,
} from "@/features/sync/householdCrypto";
import {
  isSharedKey,
  mergeSharedBags,
  type DiskStoreFile,
} from "@/features/sync/syncKeys";
import type { SaveTimings } from "@/features/sync/saveLog";

let dekPromise: Promise<CryptoKey> | null = null;

/**
 * Give up on a household request that hangs (iOS can leave one open after the
 * app was in the background), so the save fails, retries, and stops blocking
 * every later save.
 */
const READ_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 45_000;

function timeout(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal === "undefined") return undefined;
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}
let lastCloud: { file: DiskStoreFile; updatedAt: string } | null = null;
/** Bumped on every read and save, so a slow read cannot replace a newer copy. */
let cloudGen = 0;

function householdUrl(): string {
  return `${apiBase()}/api/household`;
}

/** The household key (AES-GCM), fetched once per page load. */
export async function getDek(): Promise<CryptoKey> {
  if (!dekPromise) {
    dekPromise = (async () => {
      const res = await fetch(`${householdUrl()}/key`, {
        signal: timeout(READ_TIMEOUT_MS),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Household key HTTP ${res.status}`);
      const body = (await res.json()) as { dek?: string };
      if (!body.dek) throw new Error("Household key missing");
      return importHouseholdDek(body.dek);
    })();
  }
  try {
    return await dekPromise;
  } catch (e) {
    dekPromise = null;
    throw e;
  }
}

type CloudStoreMeta = {
  empty: boolean;
  updatedAt: string;
  lastClientId: string;
  byteLength: number;
};

/** Poll without downloading/decrypting the envelope when unchanged. */
export async function getCloudStoreMeta(): Promise<CloudStoreMeta> {
  const res = await fetch(`${householdUrl()}/meta`, {
    signal: timeout(READ_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Household meta HTTP ${res.status}`);
  const body = (await res.json()) as {
    empty?: boolean;
    updatedAt?: string;
    lastClientId?: string;
    byteLength?: number;
  };
  if (body.empty || !body.updatedAt) {
    return { empty: true, updatedAt: "", lastClientId: "", byteLength: 0 };
  }
  return {
    empty: false,
    updatedAt: body.updatedAt,
    lastClientId: typeof body.lastClientId === "string" ? body.lastClientId : "",
    byteLength: Number(body.byteLength) || 0,
  };
}

export async function getCloudStore(): Promise<DiskStoreFile> {
  const gen = ++cloudGen;
  const res = await fetch(householdUrl(), {
    signal: timeout(READ_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Household GET HTTP ${res.status}`);
  const body = (await res.json()) as HouseholdEnvelope & { empty?: boolean };
  if (
    body.empty ||
    (body.v !== 1 && body.v !== 2) ||
    !body.ciphertext
  ) {
    if (gen === cloudGen) lastCloud = null;
    return {
      version: 1,
      updatedAt: "",
      bags: {},
      empty: true,
    };
  }
  const key = await getDek();
  const file = await decryptHousehold(key, body);
  if (gen === cloudGen) lastCloud = { file, updatedAt: file.updatedAt };
  return file;
}

/**
 * Fetch the key and the household copy in the background after the app opens,
 * so the first save is one upload instead of key + download + upload.
 */
export async function warmCloudStore(): Promise<void> {
  try {
    await getDek();
    if (!lastCloud) await getCloudStore();
  } catch {
    /* a save fetches what it needs itself */
  }
}

/** Test seam: forget the cached key and copy. */
export function resetCloudCacheForTests(): void {
  dekPromise = null;
  lastCloud = null;
  cloudGen = 0;
}

function bagsEqual(
  a: Record<string, string>,
  b: Record<string, string>,
): boolean {
  const ak = Object.keys(a).sort();
  const bk = Object.keys(b).sort();
  if (ak.length !== bk.length) return false;
  return ak.every((k, i) => k === bk[i] && a[k] === b[k]);
}

export async function putCloudStore(
  file: DiskStoreFile,
  deletedKeys: string[] = [],
  timings?: SaveTimings,
): Promise<DiskStoreFile> {
  const key = await getDek();
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (timings) timings.attempts = attempt + 1;
    let remote: DiskStoreFile;
    const tRemote = performance.now();
    if (
      attempt === 0 &&
      lastCloud &&
      lastCloud.updatedAt &&
      !lastCloud.file.empty
    ) {
      // Merge onto the copy this device last read or saved and upload at once.
      // If-Match makes the server refuse it (409) when another device saved
      // since; the next attempt then downloads and merges the newer copy.
      remote = lastCloud.file;
    } else {
      remote = await getCloudStore();
    }
    const tMerge = performance.now();
    if (timings) timings.downloadMs += tMerge - tRemote;
    const bags = mergeSharedBags(remote.bags ?? {}, file.bags);
    for (const keyName of deletedKeys) {
      if (isSharedKey(keyName)) delete bags[keyName];
    }
    if (
      !remote.empty &&
      bagsEqual(bags, remote.bags ?? {}) &&
      deletedKeys.every((k) => remote.bags?.[k] == null)
    ) {
      return remote;
    }
    const merged: DiskStoreFile = {
      version: 1,
      updatedAt: file.updatedAt,
      bags,
      lastClientId: file.lastClientId,
    };
    const envelope = await encryptHousehold(key, merged);
    const body = JSON.stringify(envelope);
    const tUpload = performance.now();
    if (timings) {
      timings.encryptMs += tUpload - tMerge;
      timings.kb = Math.round(body.length / 1024);
    }
    const ifMatch = remote.empty || !remote.updatedAt ? "*" : remote.updatedAt;
    const res = await fetch(householdUrl(), {
      method: "PUT",
      signal: timeout(UPLOAD_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "If-Match": ifMatch,
      },
      body,
    });
    if (timings) timings.uploadMs += performance.now() - tUpload;
    if (res.status === 409) {
      lastError = new Error("Household PUT conflict");
      continue;
    }
    if (!res.ok) throw new Error(`Household PUT HTTP ${res.status}`);
    const saved: DiskStoreFile = {
      version: 1,
      updatedAt: envelope.updatedAt,
      bags,
      lastClientId: envelope.lastClientId,
    };
    cloudGen++;
    lastCloud = { file: saved, updatedAt: saved.updatedAt };
    return saved;
  }
  throw lastError ?? new Error("Household PUT conflict");
}
