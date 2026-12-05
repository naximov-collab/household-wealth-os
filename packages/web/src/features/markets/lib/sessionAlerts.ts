/**
 * Dismissals for session alerts.
 * Live dismissals persist in a household bag so they survive a new tab.
 * Demo stays in memory and never writes the Live key.
 */

import { listBag } from "@/features/sync/bagStore";

export const SESSION_ALERT_DISMISS_KEY = "wealth-os-session-alert-dismissals-v1";
const LEGACY_DISMISS_KEY = "wealth-os:session-alert-dismissed";
const MODE_KEY = "wealth-os-data-mode";

type SessionAlertDismissal = {
  id: string;
  dismissedAt: string;
};

const dismissBag = listBag<SessionAlertDismissal>(
  SESSION_ALERT_DISMISS_KEY,
  "rows",
);

let demoDismissed = new Set<string>();
const demoListeners = new Set<() => void>();

function isDemoMode(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) === "demo";
  } catch {
    return false;
  }
}

function migrateLegacySessionDismissals(): void {
  try {
    const raw = sessionStorage.getItem(LEGACY_DISMISS_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw) as unknown;
    sessionStorage.removeItem(LEGACY_DISMISS_KEY);
    if (!Array.isArray(arr)) return;
    const ids = arr.filter((x): x is string => typeof x === "string" && !!x);
    if (ids.length === 0) return;
    const existing = dismissBag.load();
    const have = new Set(existing.map((r) => r.id));
    const extra = ids.filter((id) => !have.has(id));
    if (extra.length === 0) return;
    const now = new Date().toISOString();
    dismissBag.save([
      ...existing,
      ...extra.map((id) => ({ id, dismissedAt: now })),
    ]);
  } catch {
    /* ignore */
  }
}

export function loadDismissedSessionAlertIds(): Set<string> {
  if (isDemoMode()) return new Set(demoDismissed);
  migrateLegacySessionDismissals();
  return new Set(dismissBag.load().map((r) => r.id));
}

export function dismissSessionAlertId(id: string): Set<string> {
  if (!id) return loadDismissedSessionAlertIds();
  if (isDemoMode()) {
    demoDismissed = new Set(demoDismissed);
    demoDismissed.add(id);
    for (const fn of demoListeners) fn();
    return new Set(demoDismissed);
  }
  const rows = dismissBag.load();
  if (!rows.some((r) => r.id === id)) {
    dismissBag.save([
      ...rows,
      { id, dismissedAt: new Date().toISOString() },
    ]);
  }
  return new Set(dismissBag.load().map((r) => r.id));
}
