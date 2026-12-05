/**
 * Thesis notes, watchlist, and insight dismissals.
 * Live bag only — Demo stays in memory and never writes this key.
 */

import type { WatchCondition } from "@investment-tracker/engine";
import { defineBag, onBagsChange } from "@/features/sync/bagStore";
import type { BagEdit } from "@/features/sync/tombstones";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export const MARKET_INSIGHTS_KEY = "wealth-os-market-insights-v1";

export type ThesisStatus = "intact" | "weakening" | "broken";

export type ThesisNote = {
  /** Ticker group key (Yahoo symbol or stock name) */
  id: string;
  status: ThesisStatus;
  note: string;
  updatedAt: string;
};

export type WatchItem = {
  id: string;
  label: string;
  symbol: string;
  notedAt: string;
  note?: string;
  priceWhenNoted?: number;
  /** Optional Scout entry conditions. All must be met before the row is ready. */
  conditions?: WatchCondition[];
  /** Why this name is on the watchlist (from Scout or a note). */
  why?: string;
  /** Fit 0–100 for the lenses on screen when this name was added. */
  fitWhenAdded?: number;
  /** Set when this watch was created from a full exit. */
  exitRef?: {
    stock: string;
    lastSellDate?: string;
    lastSellPriceGbp?: number | null;
  };
  updatedAt: string;
};

export type Dismissal = {
  id: string;
  reason: string;
  updatedAt: string;
};

export type InsightsFile = {
  version: 1;
  updatedAt: string;
  notes: ThesisNote[];
  watchlist: WatchItem[];
  dismissals: Dismissal[];
};

function emptyInsightsFile(): InsightsFile {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    notes: [],
    watchlist: [],
    dismissals: [],
  };
}

function asNotes(value: unknown): ThesisNote[] {
  if (!Array.isArray(value)) return [];
  return value.filter((n): n is ThesisNote => !!n && typeof n.id === "string");
}

function asWatches(value: unknown): WatchItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((w): w is WatchItem => !!w && typeof w.id === "string");
}

function asDismissals(value: unknown): Dismissal[] {
  if (!Array.isArray(value)) return [];
  return value.filter((d): d is Dismissal => !!d && typeof d.id === "string");
}

/** Keep lists even when `version` is missing — a strict check wiped Live watches. */
export function readInsightsFile(
  parsed: Record<string, unknown>,
): InsightsFile | null {
  const hasLists =
    Array.isArray(parsed.notes) ||
    Array.isArray(parsed.watchlist) ||
    Array.isArray(parsed.dismissals);
  if (!hasLists && parsed.version !== 1) return null;
  return {
    version: 1,
    updatedAt:
      typeof parsed.updatedAt === "string"
        ? parsed.updatedAt
        : new Date().toISOString(),
    notes: asNotes(parsed.notes),
    watchlist: asWatches(parsed.watchlist),
    dismissals: asDismissals(parsed.dismissals),
  };
}

const insightsBag = defineBag<InsightsFile>({
  key: MARKET_INSIGHTS_KEY,
  empty: emptyInsightsFile,
  read: readInsightsFile,
  write: (file) => ({
    notes: file.notes,
    watchlist: file.watchlist,
    dismissals: file.dismissals,
  }),
  tombstones: true,
});

export function upsertWatchItem(file: InsightsFile, item: WatchItem): InsightsFile {
  const rest = file.watchlist.filter((w) => w.id !== item.id);
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    notes: file.notes,
    watchlist: [...rest, { ...item, updatedAt: new Date().toISOString() }],
    dismissals: file.dismissals,
  };
}

export function removeWatchItem(file: InsightsFile, id: string): InsightsFile {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    notes: file.notes,
    watchlist: file.watchlist.filter((w) => w.id !== id),
    dismissals: file.dismissals,
  };
}

export function upsertDismissal(
  file: InsightsFile,
  id: string,
  reason: string,
): InsightsFile {
  const rest = file.dismissals.filter((d) => d.id !== id);
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    notes: file.notes,
    watchlist: file.watchlist,
    dismissals: [
      ...rest,
      { id, reason, updatedAt: new Date().toISOString() },
    ],
  };
}

export function dismissalIdSet(file: InsightsFile): Set<string> {
  return new Set(file.dismissals.map((d) => d.id));
}

/** Live-only read of the insights bag (tests and post-import hooks). */
export function loadLiveInsights(): InsightsFile {
  return insightsBag.load();
}

/**
 * One Live snapshot for every reader. A same-tab save does not fire
 * `storage`, so the watchlist page (a different hook instance from the
 * button that writes) would keep the old rows until a reload.
 */
let liveSnapshot: InsightsFile | null = null;
const liveListeners = new Set<() => void>();
let liveRemoteBound = false;

function readLiveSnapshot(): InsightsFile {
  if (!liveSnapshot) liveSnapshot = insightsBag.load();
  return liveSnapshot;
}

function publishLiveInsights(next: InsightsFile, edit?: BagEdit): void {
  const previous = liveSnapshot;
  liveSnapshot = next;
  try {
    insightsBag.save(next, edit);
  } catch (err) {
    liveSnapshot = previous;
    throw err;
  }
  for (const listener of liveListeners) listener();
}

function bindLiveRemote(): void {
  if (liveRemoteBound || typeof window === "undefined") return;
  liveRemoteBound = true;
  onBagsChange([MARKET_INSIGHTS_KEY], () => {
    liveSnapshot = insightsBag.load();
    for (const listener of liveListeners) listener();
  });
}

/** Same-tab and other-tab readers of the Live insights bag. */
export function subscribeLiveInsights(onStoreChange: () => void): () => void {
  bindLiveRemote();
  liveListeners.add(onStoreChange);
  return () => {
    liveListeners.delete(onStoreChange);
  };
}

/** Live-only write of the insights bag. Notifies same-tab readers. */
export function saveLiveInsights(file: InsightsFile, edit?: BagEdit): void {
  publishLiveInsights(file, edit);
}

export function newWatchId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `wl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Shared Demo memory so Scout, Review and Insights see the same watchlist. */
const DEMO_SEED_ASOF = new Date().toISOString();
let demoInsightsFile: InsightsFile = {
  ...emptyInsightsFile(),
  watchlist: [
    {
      id: "demo-ready-asml",
      label: "ASML Holding",
      symbol: "ASML",
      notedAt: DEMO_SEED_ASOF,
      updatedAt: DEMO_SEED_ASOF,
      why: "Demo seed — momentum check already met, so the watchlist can mark it ready",
      conditions: [
        { kind: "rsi-below", value: 55 },
        { kind: "fund-val-at-least", value: 0.6 },
      ],
    },
    {
      id: "demo-waiting-itx",
      label: "Inditex",
      symbol: "ITX.MC",
      notedAt: DEMO_SEED_ASOF,
      updatedAt: DEMO_SEED_ASOF,
      why: "Demo seed — Match has faded and checks are still waiting",
      fitWhenAdded: 88,
      conditions: [{ kind: "rsi-below", value: 35 }],
    },
  ],
};
const demoInsightsListeners = new Set<() => void>();

function notifyDemoInsights(): void {
  for (const listener of demoInsightsListeners) listener();
}

const serverInsightsSnapshot = emptyInsightsFile();

/** Live persist + Demo in-memory (shared across pages). */
export function useInsightsBag(isDemo: boolean): {
  file: InsightsFile;
  setFile: (next: InsightsFile, edit?: BagEdit) => void;
} {
  const live = useSyncExternalStore(
    subscribeLiveInsights,
    readLiveSnapshot,
    () => serverInsightsSnapshot,
  );
  const [demoFile, setDemoFile] = useState<InsightsFile>(
    () => demoInsightsFile,
  );

  useEffect(() => {
    if (!isDemo) return;
    setDemoFile(demoInsightsFile);
    const onChange = () => setDemoFile(demoInsightsFile);
    demoInsightsListeners.add(onChange);
    return () => {
      demoInsightsListeners.delete(onChange);
    };
  }, [isDemo]);

  const setFile = useCallback(
    (next: InsightsFile, edit?: BagEdit) => {
      if (isDemo) {
        demoInsightsFile = next;
        setDemoFile(next);
        notifyDemoInsights();
        return;
      }
      publishLiveInsights(next, edit);
    },
    [isDemo],
  );

  return { file: isDemo ? demoFile : live, setFile };
}
