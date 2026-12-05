/**
 * Scout universe from Worker (Live) or Demo seed.
 * Live caches the public snapshot in IndexedDB (not a household bag).
 * `recalculateLocal` reloads Demo/device baseline + overlays only — never
 * Yahoo tape fan-out, universe-refresh, or EDGAR (free-tier safe).
 */

import { useEffect, useState } from "react";
import {
  applyInsiderOverlay,
  applySmartMoney13fOverlay,
  applyTrustedTrustOverlay,
  type ScoutSnapshot,
} from "@investment-tracker/engine";
import { apiBase } from "@/shared/apiBase";
import {
  applyUpcomingCalendar,
  DEMO_SCOUT_UNIVERSE,
} from "@/features/markets/lib/scoutUniverse";
import { LOOKTHROUGH_FUNDS } from "@/features/markets/lib/lookthroughFixture";
import { DEMO_SCOUT_BRIEF, type ScoutBrief } from "@/features/markets/lib/scoutBrief";
import smartMoneyFile from "@/features/markets/data/smart-money.json";
import insidersFile from "@/features/markets/data/insiders-us.json";
import marketEventsFile from "@/features/markets/data/market-events.json";
import { currentDate } from "@investment-tracker/core";
import {
  daysUntilEvent,
  fetchCuratedMarketEvents,
} from "@/features/markets/lib/marketEvents";

/** Where the Scout list came from. Live must not silently show Demo names. */
type ScoutUniverseOrigin = "demo" | "live" | "demo-fallback";

export function resolveScoutUniverseBase(
  isDemo: boolean,
  liveItems: ScoutSnapshot[] | null | undefined,
): { items: ScoutSnapshot[]; origin: ScoutUniverseOrigin } {
  if (isDemo) return { items: DEMO_SCOUT_UNIVERSE, origin: "demo" };
  if (liveItems && liveItems.length > 0) {
    return { items: liveItems, origin: "live" };
  }
  return { items: DEMO_SCOUT_UNIVERSE, origin: "demo-fallback" };
}

/** Educational Demo clusters so the Insider lens is visible offline. */
const DEMO_INSIDER_ITEMS = [
  {
    symbol: "MELI",
    score: 0.92,
    buyerCount: 3,
    cluster: true,
  },
  {
    symbol: "AVGO",
    score: 0.85,
    buyerCount: 2,
    cluster: true,
  },
];

type UniverseResponse = {
  items?: ScoutSnapshot[];
  asOf?: string;
  sessionDay?: string;
  counts?: Record<string, number>;
  set?: string;
  brief?: ScoutBrief | null;
};

type CachedUniverse = {
  items: ScoutSnapshot[];
  savedAt: number;
  asOf?: string | null;
  sessionDay?: string | null;
  /** Missing means an older cache from before the brief. Null means we asked. */
  brief?: ScoutBrief | null;
};

const IDB_NAME = "wealth-os-universe-v2";
const IDB_STORE = "snapshot";
const IDB_KEY = "all";
const MAX_AGE_MS = 24 * 86_400_000;
/** Re-fetch from `/api/universe` in the background so last night's scores land. */
const REVALIDATE_MS = 60 * 60 * 1000;

let memUniverse: ScoutSnapshot[] | null = null;
let memSavedAt = 0;
let memAsOf: string | null = null;
let memSessionDay: string | null = null;
let memBrief: ScoutBrief | null | undefined = undefined;

function blankToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

function withSmartMoneyOverlays(
  items: ScoutSnapshot[],
  opts?: { demo?: boolean; eventItems?: Array<{
    symbol: string;
    kind: string;
    date: string;
    title?: string;
    daysUntil: number;
  }> },
): ScoutSnapshot[] {
  const withTrusts = applyTrustedTrustOverlay(items, LOOKTHROUGH_FUNDS);
  const smartRows =
    (
      smartMoneyFile as {
        items?: Array<{
          symbol: string;
          name?: string;
          weight: number;
          managerLabels?: string[];
          managers?: string[];
        }>;
      }
    ).items ?? [];
  const with13f = applySmartMoney13fOverlay(withTrusts, smartRows);
  const insiderRows = [
    ...((insidersFile as { items?: Array<{
      symbol: string;
      score: number;
      buyerCount?: number;
      cluster?: boolean;
    }> }).items ?? []),
    ...(opts?.demo ? DEMO_INSIDER_ITEMS : []),
  ];
  const withInsiders = applyInsiderOverlay(with13f, insiderRows);
  const asOf = currentDate();
  const eventItems =
    opts?.eventItems ??
    ((marketEventsFile as { items?: Array<{
      symbol?: string;
      kind?: string;
      date?: string;
      title?: string;
    }> }).items ?? [])
      .map((row) => {
        const symbol = String(row.symbol ?? "").trim().toUpperCase();
        const date = String(row.date ?? "").slice(0, 10);
        if (!symbol || !date) return null;
        const daysUntil = daysUntilEvent(date, asOf);
        if (daysUntil < 0 || daysUntil > 45) return null;
        return {
          symbol,
          kind: String(row.kind ?? "guidance"),
          date,
          title: row.title?.trim(),
          daysUntil,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r != null);
  return applyUpcomingCalendar(withInsiders, eventItems);
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function rememberUniverse(cache: CachedUniverse): void {
  memUniverse = cache.items;
  memSavedAt = cache.savedAt;
  memAsOf = blankToNull(cache.asOf);
  memSessionDay = blankToNull(cache.sessionDay);
  memBrief = cache.brief;
}

async function idbGet(): Promise<CachedUniverse | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () =>
      resolve((req.result as CachedUniverse | undefined) ?? null);
    req.onerror = () => resolve(null);
  });
}

async function idbPut(cache: CachedUniverse): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(cache, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function fetchScoutUniverseNetwork(): Promise<CachedUniverse> {
  const res = await fetch(`${apiBase()}/api/universe`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`universe HTTP ${res.status}`);
  const data = (await res.json()) as UniverseResponse;
  const items = data.items ?? [];
  const cache: CachedUniverse = {
    items,
    savedAt: Date.now(),
    asOf: blankToNull(data.asOf),
    sessionDay: blankToNull(data.sessionDay),
    brief: data.brief ?? null,
  };
  if (items.length > 0) {
    rememberUniverse(cache);
    void idbPut(cache);
  }
  return cache;
}

let scoutUniverseInflight: Promise<CachedUniverse> | null = null;

async function fetchScoutUniverse(): Promise<CachedUniverse> {
  if (scoutUniverseInflight) return scoutUniverseInflight;
  const run = loadScoutUniverse().finally(() => {
    scoutUniverseInflight = null;
  });
  scoutUniverseInflight = run;
  return run;
}

async function loadScoutUniverse(): Promise<CachedUniverse> {
  const cached = memUniverse?.length
    ? {
        items: memUniverse,
        savedAt: memSavedAt,
        asOf: memAsOf,
        sessionDay: memSessionDay,
        brief: memBrief,
      }
    : await idbGet();
  if (cached?.items?.length) {
    rememberUniverse({
      items: cached.items,
      savedAt: cached.savedAt || Date.now(),
      asOf: cached.asOf,
      sessionDay: cached.sessionDay,
      brief: cached.brief,
    });
    const age = Date.now() - memSavedAt;
    const hasMeta = !!(
      blankToNull(cached.asOf) || blankToNull(cached.sessionDay)
    );
    if (!hasMeta || cached.brief == null) {
      try {
        return await fetchScoutUniverseNetwork();
      } catch {
        return { ...cached, brief: cached.brief ?? null };
      }
    }
    if (Number.isFinite(age) && age < REVALIDATE_MS) return cached;
    if (Number.isFinite(age) && age < MAX_AGE_MS) {
      void fetchScoutUniverseNetwork().catch(() => undefined);
      return cached;
    }
  }
  return fetchScoutUniverseNetwork();
}

/** Where a local recalculate pulled its baseline from (never Yahoo / EDGAR). */
export type ScoutRecalcSource = "demo-seed" | "device-cache";

/**
 * Reload bundled Demo seed or the on-device Live snapshot, then re-apply
 * overlays. Does **not** call `/api/universe`, tape history, universe refresh,
 * or EDGAR — safe on Cloudflare free tier as a household button.
 */
async function loadLocalBaseline(isDemo: boolean): Promise<{
  items: ScoutSnapshot[];
  source: ScoutRecalcSource;
}> {
  if (isDemo) {
    return { items: DEMO_SCOUT_UNIVERSE, source: "demo-seed" };
  }
  if (memUniverse?.length) {
    return { items: memUniverse, source: "device-cache" };
  }
  const cached = await idbGet();
  if (cached?.items?.length) {
    rememberUniverse({
      items: cached.items,
      savedAt: cached.savedAt || Date.now(),
      asOf: cached.asOf,
      sessionDay: cached.sessionDay,
    });
    return { items: cached.items, source: "device-cache" };
  }
  // No Live snapshot on device yet — Demo seed keeps the button offline-safe.
  return { items: DEMO_SCOUT_UNIVERSE, source: "demo-seed" };
}

export function useScoutUniverse(isDemo: boolean): {
  universe: ScoutSnapshot[];
  loading: boolean;
  /** Overlay publish ISO from `/api/universe` — never a client clock. */
  tapeAsOf: string | null;
  /** Overlay session day (YYYY-MM-DD) when the nightly job stamped one. */
  sessionDay: string | null;
  /** Live vs Demo vs a Demo list shown because Live did not load. */
  origin: ScoutUniverseOrigin;
  /** Local-only: reload Demo/device baseline + overlays; no Worker tape fan-out. */
  recalculateLocal: () => Promise<ScoutRecalcSource>;
  /** Retirement brief from the desktop job. Demo uses a labelled sample. */
  brief: ScoutBrief | null;
} {
  const [universe, setUniverse] = useState<ScoutSnapshot[]>(() =>
    withSmartMoneyOverlays(isDemo ? DEMO_SCOUT_UNIVERSE : [], { demo: isDemo }),
  );
  const [loading, setLoading] = useState(!isDemo);
  const [tapeAsOf, setTapeAsOf] = useState<string | null>(null);
  const [sessionDay, setSessionDay] = useState<string | null>(null);
  const [origin, setOrigin] = useState<ScoutUniverseOrigin>(
    isDemo ? "demo" : "live",
  );
  const [brief, setBrief] = useState<ScoutBrief | null>(
    isDemo ? DEMO_SCOUT_BRIEF : null,
  );

  useEffect(() => {
    if (isDemo) {
      setUniverse(withSmartMoneyOverlays(DEMO_SCOUT_UNIVERSE, { demo: true }));
      setTapeAsOf(null);
      setSessionDay(null);
      setOrigin("demo");
      setBrief(DEMO_SCOUT_BRIEF);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchScoutUniverse()
      .then(async (cache) => {
        if (cancelled) return;
        const resolved = resolveScoutUniverseBase(false, cache.items);
        const asOf = currentDate();
        let eventItems: Array<{
          symbol: string;
          kind: string;
          date: string;
          title?: string;
          daysUntil: number;
        }> | undefined;
        try {
          const remote = await fetchCuratedMarketEvents({ withinDays: 45 });
          eventItems = remote.map((e) => ({
            symbol: e.symbol,
            kind: e.kind,
            date: e.date,
            title: e.title,
            daysUntil: daysUntilEvent(e.date, asOf),
          }));
        } catch {
          eventItems = undefined;
        }
        if (cancelled) return;
        setUniverse(
          withSmartMoneyOverlays(resolved.items, {
            demo: resolved.origin !== "live",
            eventItems,
          }),
        );
        setOrigin(resolved.origin);
        setTapeAsOf(
          resolved.origin === "live" ? blankToNull(cache.asOf) : null,
        );
        setSessionDay(
          resolved.origin === "live" ? blankToNull(cache.sessionDay) : null,
        );
        setBrief(resolved.origin === "live" ? (cache.brief ?? null) : null);
      })
      .catch(() => {
        if (cancelled) return;
        const resolved = resolveScoutUniverseBase(false, null);
        setUniverse(withSmartMoneyOverlays(resolved.items, { demo: true }));
        setOrigin(resolved.origin);
        setTapeAsOf(null);
        setSessionDay(null);
        setBrief(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo]);

  const recalculateLocal = async (): Promise<ScoutRecalcSource> => {
    const { items, source } = await loadLocalBaseline(isDemo);
    const fallback = !isDemo && source === "demo-seed";
    setUniverse(
      withSmartMoneyOverlays(items, {
        demo: isDemo || fallback,
      }),
    );
    setOrigin(isDemo ? "demo" : fallback ? "demo-fallback" : "live");
    return source;
  };

  return { universe, loading, tapeAsOf, sessionDay, origin, recalculateLocal, brief };
}
