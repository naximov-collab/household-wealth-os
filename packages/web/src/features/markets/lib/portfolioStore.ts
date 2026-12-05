import {
  migrateSnapshot,
  type PortfolioSnapshot,
} from "@/features/markets/lib/portfolioTypes";

const STORAGE_KEY = "hl-portfolio-snapshot-v2";
const LEGACY_KEY = "hl-portfolio-snapshot-v1";

export function loadSnapshot(): PortfolioSnapshot | null {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const raw = current ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const migrated = migrateSnapshot(parsed);
    if (migrated) {
      // Persist an upgrade only when the stored text actually changes, and keep
      // the book's own clock. Re-saving on every load (with a new clock) sent the
      // whole household store up again each time a page opened.
      const next = JSON.stringify({
        ...migrated,
        version: 2,
        updatedAt: migrated.updatedAt ?? migrated.importedAt,
      });
      if (next !== current) localStorage.setItem(STORAGE_KEY, next);
      if (localStorage.getItem(LEGACY_KEY)) {
        localStorage.removeItem(LEGACY_KEY);
      }
    }
    return migrated;
  } catch {
    return null;
  }
}

export function saveSnapshot(
  snapshot: PortfolioSnapshot,
  opts: { bumpClock?: boolean } = {},
): void {
  const v2 = migrateSnapshot(snapshot) ?? snapshot;
  const bumpClock = opts.bumpClock !== false;
  const updatedAt = bumpClock
    ? new Date().toISOString()
    : (v2.updatedAt ?? v2.importedAt);
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...v2, version: 2, updatedAt }),
  );
}

export function clearSnapshot(): void {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(LEGACY_KEY);
}

/** Disabled — plaintext holdings must not leave the browser. */
export async function syncSnapshotToApi(
  _snapshot: PortfolioSnapshot,
): Promise<{ ok: boolean; error?: string }> {
  return { ok: true };
}
