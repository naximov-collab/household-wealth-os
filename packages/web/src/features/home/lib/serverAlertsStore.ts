/**
 * Unread phone alerts (Market scan changes, your price rules) from the last week, shared
 * by Today's "Needs you" list and the Today tab badge — one fetch, one answer.
 * Live site only; Demo and the desktop dev server have no alert store.
 */

import { useEffect, useState } from "react";
import {
  fetchFiredAlerts,
  markAlertRead,
  type FiredAlert,
} from "@/features/settings/lib/phoneAlerts";

/** Older unread alerts stay on the Alerts page but leave "Needs you". */
const RECENT_MS = 7 * 86_400_000;
const REFRESH_MS = 5 * 60_000;

let items: FiredAlert[] = [];
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<(rows: FiredAlert[]) => void>();

function emit() {
  for (const l of listeners) l(items);
}

/** Unread and recent — what still needs a look. Pure, for tests. */
export function recentUnread(rows: FiredAlert[], now: number): FiredAlert[] {
  return rows.filter(
    (a) => !a.read_at && now - Date.parse(a.fired_at) <= RECENT_MS,
  );
}

async function refresh(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = fetchFiredAlerts()
    .then(({ items: rows }) => {
      items = recentUnread(rows, Date.now());
      loadedAt = Date.now();
      emit();
    })
    .catch(() => {
      /* offline: keep what we had */
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Mark one alert read (opening it from Today does this). */
export function dismissServerAlert(id: string): void {
  items = items.filter((a) => a.id !== id);
  emit();
  void markAlertRead(id).catch(() => {});
}

export function useUnreadServerAlerts(enabled: boolean): FiredAlert[] {
  const [rows, setRows] = useState<FiredAlert[]>(enabled ? items : []);
  useEffect(() => {
    if (!enabled) {
      setRows([]);
      return;
    }
    listeners.add(setRows);
    setRows(items);
    if (Date.now() - loadedAt > REFRESH_MS) void refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    return () => {
      listeners.delete(setRows);
      window.clearInterval(id);
    };
  }, [enabled]);
  return rows;
}
