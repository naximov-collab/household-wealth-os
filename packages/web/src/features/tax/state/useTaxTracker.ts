/**
 * The tax tracker book for the Tracker page: Live from the synced bag, a
 * read-only sample in Demo. Every change saves at once.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import type { TaxEntry, TaxTrackerSettings } from "@investment-tracker/core";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBagReload } from "@/features/sync/useBagReload";
import { TAX_TRACKER_KEY, taxTrackerBag, type TaxTrackerBook } from "@/features/tax/lib/taxTrackerStore";
import { demoTaxTrackerBook } from "@/features/tax/lib/demoTaxTracker";

export function useTaxTracker() {
  const { isDemo } = useAppMode();
  const [live, setLive] = useState<TaxTrackerBook>(() => taxTrackerBag.load());
  const liveRef = useRef(live);
  liveRef.current = live;
  useBagReload([TAX_TRACKER_KEY], taxTrackerBag.load, liveRef, setLive);

  const demo = useMemo(() => (isDemo ? demoTaxTrackerBook() : null), [isDemo]);
  const book = demo ?? live;
  const readOnly = isDemo;

  const commit = useCallback(
    (next: TaxTrackerBook, removedIds?: string[]) => {
      if (isDemo) return;
      liveRef.current = next;
      taxTrackerBag.save(next, removedIds?.length ? { removedIds } : undefined);
      setLive(next);
    },
    [isDemo],
  );

  /** Adds entries, skipping ids already there; returns how many were new. */
  const addEntries = useCallback(
    (entries: TaxEntry[]) => {
      const have = new Set(liveRef.current.entries.map((e) => e.id));
      const fresh = entries.filter((e) => !have.has(e.id));
      if (fresh.length) commit({ ...liveRef.current, entries: [...liveRef.current.entries, ...fresh] });
      return fresh.length;
    },
    [commit],
  );

  const saveEntry = useCallback(
    (entry: TaxEntry) => {
      const cur = liveRef.current;
      const exists = cur.entries.some((e) => e.id === entry.id);
      commit({ ...cur, entries: exists ? cur.entries.map((e) => (e.id === entry.id ? entry : e)) : [...cur.entries, entry] });
    },
    [commit],
  );

  const removeEntries = useCallback(
    (ids: string[]) => {
      const drop = new Set(ids);
      const cur = liveRef.current;
      commit({ ...cur, entries: cur.entries.filter((e) => !drop.has(e.id)) }, ids);
    },
    [commit],
  );

  const saveSettings = useCallback(
    (settings: TaxTrackerSettings) => commit({ ...liveRef.current, settings }),
    [commit],
  );

  /** Replace settings and add entries in one save (the tracker import). */
  const importBook = useCallback(
    (settings: TaxTrackerSettings, entries: TaxEntry[]) => {
      const cur = liveRef.current;
      const have = new Set(cur.entries.map((e) => e.id));
      const fresh = entries.filter((e) => !have.has(e.id));
      commit({ settings, entries: [...cur.entries, ...fresh] });
      return fresh.length;
    },
    [commit],
  );

  return { book, readOnly, addEntries, saveEntry, removeEntries, saveSettings, importBook };
}
