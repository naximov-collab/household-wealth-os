import { useEffect, useRef, useState } from "react";
import {
  getDiskSyncStatus,
  pushToDisk,
  subscribeDiskSync,
} from "@/features/sync/localDiskSync";
import {
  clocksEqual,
  idleSyncClock,
  rawSyncTone,
  stepSyncPresentation,
  SYNC_LABELS,
  unsavedWarning,
  type SyncClock,
  type SyncTone,
  type UnsavedWarning,
} from "@/features/sync/syncPresentation";

export type SyncPresentation = {
  tone: SyncTone;
  label: string;
  visible: boolean;
  canRetry: boolean;
  retrying: boolean;
  retry: () => Promise<void>;
  /** Page-wide warning when this device has not saved for a while. */
  warning: UnsavedWarning | null;
};

export function useSyncPresentation(isDemo: boolean): SyncPresentation {
  const [disk, setDisk] = useState(() => getDiskSyncStatus());
  const [clock, setClock] = useState<SyncClock>(idleSyncClock);
  const [retrying, setRetrying] = useState(false);
  const clockRef = useRef(clock);
  clockRef.current = clock;

  useEffect(() => subscribeDiskSync(setDisk), []);

  // Re-check the unsaved age once a minute while there is something unsaved.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!disk.dirty) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [disk.dirty]);

  const raw = rawSyncTone({
    isDemo,
    available: disk.available,
    dirty: disk.dirty,
    lastError: disk.lastError,
  });

  useEffect(() => {
    const apply = () => {
      const next = stepSyncPresentation(Date.now(), raw, clockRef.current);
      if (clocksEqual(next, clockRef.current)) return;
      clockRef.current = next;
      setClock(next);
    };
    apply();
    const watching =
      raw === "saving" ||
      clockRef.current.tone === "saving" ||
      clockRef.current.tone === "saved";
    if (!watching) return;
    const id = window.setInterval(apply, 80);
    return () => window.clearInterval(id);
  }, [raw]);

  async function retry() {
    setRetrying(true);
    try {
      await pushToDisk("merge");
    } finally {
      setRetrying(false);
    }
  }

  return {
    tone: clock.tone,
    label: retrying && clock.tone === "error" ? "Saving" : SYNC_LABELS[clock.tone],
    visible: clock.tone !== "quiet",
    canRetry: clock.tone === "error" || clock.tone === "offline",
    retrying,
    retry,
    warning: unsavedWarning({
      isDemo,
      dirty: disk.dirty,
      unsavedSince: disk.unsavedSince,
      lastError: disk.lastError,
      now,
    }),
  };
}
