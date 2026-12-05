/** Visible sync tone. Raw dirty flashes are held back so the chrome stays still. */

export type SyncRawTone = "quiet" | "saving" | "offline" | "error";
export type SyncTone = SyncRawTone | "saved";

export type SyncClock = {
  tone: SyncTone;
  pendingSince: number | null;
  savingShownAt: number | null;
  savedAt: number | null;
};

/** Hide a save that finishes in a blink. */
export const SYNC_SHOW_AFTER_MS = 480;
/** Once Saving is on screen, keep it long enough to read. */
export const SYNC_MIN_SAVING_MS = 640;
/** Soft Saved confirmation, then fade back to Live data. */
export const SYNC_HOLD_SAVED_MS = 1400;

export const idleSyncClock: SyncClock = {
  tone: "quiet",
  pendingSince: null,
  savingShownAt: null,
  savedAt: null,
};

export const SYNC_LABELS: Record<SyncTone, string> = {
  quiet: "",
  saving: "Saving",
  saved: "Saved",
  offline: "Offline",
  error: "Retry",
};

export function rawSyncTone(s: {
  isDemo: boolean;
  available: boolean;
  dirty: boolean;
  lastError: string | null;
}): SyncRawTone {
  if (s.isDemo) return "quiet";
  if (!s.available && s.lastError) {
    return s.dirty ? "error" : "offline";
  }
  if (s.lastError) return "error";
  if (s.dirty) return "saving";
  return "quiet";
}

export function stepSyncPresentation(
  now: number,
  raw: SyncRawTone,
  prev: SyncClock,
): SyncClock {
  if (raw === "error" || raw === "offline") {
    return {
      tone: raw,
      pendingSince: null,
      savingShownAt: null,
      savedAt: null,
    };
  }

  if (raw === "saving") {
    const pendingSince = prev.pendingSince ?? now;
    if (prev.tone === "saving") {
      return { ...prev, pendingSince, savedAt: null };
    }
    if (now - pendingSince >= SYNC_SHOW_AFTER_MS) {
      return {
        tone: "saving",
        pendingSince,
        savingShownAt: prev.savingShownAt ?? now,
        savedAt: null,
      };
    }
    return {
      tone: prev.tone === "saved" ? "saved" : "quiet",
      pendingSince,
      savingShownAt: null,
      savedAt: prev.tone === "saved" ? prev.savedAt : null,
    };
  }

  if (prev.tone === "saving" && prev.savingShownAt != null) {
    if (now - prev.savingShownAt < SYNC_MIN_SAVING_MS) return prev;
    return {
      tone: "saved",
      pendingSince: null,
      savingShownAt: null,
      savedAt: now,
    };
  }

  if (prev.tone === "saved" && prev.savedAt != null) {
    if (now - prev.savedAt < SYNC_HOLD_SAVED_MS) {
      return { ...prev, pendingSince: null, savingShownAt: null };
    }
  }

  return idleSyncClock;
}

export function clocksEqual(a: SyncClock, b: SyncClock): boolean {
  return (
    a.tone === b.tone &&
    a.pendingSince === b.pendingSince &&
    a.savingShownAt === b.savingShownAt &&
    a.savedAt === b.savedAt
  );
}

/** Unsaved this long (across visits) before the page-wide warning shows. */
const UNSAVED_WARN_AFTER_MS = 10 * 60 * 1000;

export type UnsavedWarning = {
  /** When this device's unconfirmed changes began (ISO). */
  since: string;
  /** Last error text from the household store, if any. */
  reason: string | null;
};

/**
 * Page-wide "not saved" warning. Driven by a timestamp kept across visits, so a
 * store that keeps refusing saves (as in Sep–Nov 2026, when every short visit
 * showed only a small Retry mark) is flagged on the next open, not after another
 * ten minutes of one sitting.
 */
export function unsavedWarning(s: {
  isDemo: boolean;
  dirty: boolean;
  unsavedSince: string | null;
  lastError: string | null;
  now: number;
}): UnsavedWarning | null {
  if (s.isDemo || !s.dirty || !s.unsavedSince) return null;
  const since = Date.parse(s.unsavedSince);
  if (!Number.isFinite(since)) return null;
  if (s.now - since < UNSAVED_WARN_AFTER_MS) return null;
  return { since: s.unsavedSince, reason: s.lastError };
}
