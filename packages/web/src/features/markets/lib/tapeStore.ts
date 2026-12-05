/**
 * Browser cache of public daily OHLCV from `/api/tape` (or Demo fixtures).
 * Not a Live bag — never synced through the household blob.
 */

import type { DailyBar } from "@investment-tracker/engine";
import { apiBase } from "@/shared/apiBase";

export type TapeSeries = {
  symbol: string;
  bars: DailyBar[];
  currency: string | null;
  updatedAt: string;
  source: "yahoo" | "demo";
};

const IDB_NAME = "wealth-os-tape-v1";
const IDB_STORE = "series";
const MEM = new Map<string, TapeSeries>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "symbol" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(symbol: string): Promise<TapeSeries | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(symbol);
    req.onsuccess = () => resolve((req.result as TapeSeries | undefined) ?? null);
    req.onerror = () => resolve(null);
  });
}

async function idbPut(series: TapeSeries): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(series);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Deterministic Demo tape so Holding / chips never sit empty offline. */
export function buildDemoTape(symbol: string, days = 320): TapeSeries {
  const bars: DailyBar[] = [];
  // Stable seed from symbol chars.
  let seed = 0;
  for (let i = 0; i < symbol.length; i++) seed = (seed * 31 + symbol.charCodeAt(i)) >>> 0;
  let px = 80 + (seed % 200);
  const start = Date.UTC(2024, 0, 2);
  for (let i = 0; i < days; i++) {
    const t = new Date(start + i * 86_400_000);
    // Skip weekends roughly.
    const wd = t.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const day = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
    const wave = Math.sin((i + seed) / 18) * 2.2 + Math.cos((i + seed) / 7) * 0.8;
    const o = px;
    px = Math.max(5, px + wave * 0.35 + ((seed + i) % 5) * 0.02);
    const h = Math.max(o, px) + 0.6;
    const l = Math.min(o, px) - 0.6;
    bars.push([day, o, h, l, px, 10_000 + i * 17]);
  }
  return {
    symbol,
    bars,
    currency: symbol.endsWith(".L") ? "GBp" : "USD",
    updatedAt: new Date().toISOString(),
    source: "demo",
  };
}

async function fetchTapeFromWorker(
  symbols: string[],
  since?: string,
): Promise<Record<string, TapeSeries>> {
  const q = new URLSearchParams({ symbols: symbols.join(",") });
  if (since) q.set("since", since);
  const res = await fetch(`${apiBase()}/api/tape?${q}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`tape HTTP ${res.status}`);
  const data = (await res.json()) as {
    symbols?: Record<
      string,
      {
        bars?: DailyBar[];
        currency?: string | null;
        updatedAt?: string;
        source?: string;
      }
    >;
  };
  const out: Record<string, TapeSeries> = {};
  for (const [symbol, row] of Object.entries(data.symbols ?? {})) {
    if (!row.bars?.length) continue;
    const series: TapeSeries = {
      symbol,
      bars: row.bars,
      currency: row.currency ?? null,
      updatedAt: row.updatedAt ?? new Date().toISOString(),
      source: "yahoo",
    };
    out[symbol] = series;
    MEM.set(symbol, series);
    void idbPut(series);
  }
  return out;
}

async function fetchHistoryAsTape(symbol: string): Promise<TapeSeries | null> {
  const res = await fetch(
    `${apiBase()}/api/history?symbol=${encodeURIComponent(symbol)}&range=5y&interval=1d`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    points?: Array<[number, number]>;
    gmtoffset?: number;
    currency?: string | null;
  };
  const offset = data.gmtoffset ?? 0;
  const bars: DailyBar[] = [];
  for (const [t, close] of data.points ?? []) {
    if (!(close > 0)) continue;
    const local = new Date((t + offset) * 1000);
    const day = `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`;
    bars.push([day, close, close, close, close, 0]);
  }
  if (bars.length === 0) return null;
  const series: TapeSeries = {
    symbol,
    bars,
    currency: data.currency ?? null,
    updatedAt: new Date().toISOString(),
    source: "yahoo",
  };
  MEM.set(symbol, series);
  void idbPut(series);
  return series;
}

/**
 * Load one symbol’s daily tape. Demo always uses the fixture.
 * Live: memory → IndexedDB → `/api/tape` → `/api/history` fallback.
 */
export async function loadTapeSeries(
  symbol: string,
  opts?: { demo?: boolean },
): Promise<TapeSeries | null> {
  if (!symbol) return null;
  if (opts?.demo) {
    const demo = buildDemoTape(symbol);
    MEM.set(symbol, demo);
    return demo;
  }
  const mem = MEM.get(symbol);
  if (mem && mem.bars.length > 0) return mem;
  const cached = await idbGet(symbol);
  if (cached?.bars?.length) {
    MEM.set(symbol, cached);
    // Refresh in background when older than a day.
    const age = Date.now() - Date.parse(cached.updatedAt);
    if (Number.isFinite(age) && age > 86_400_000) {
      void fetchTapeFromWorker([symbol]).catch(() => undefined);
    }
    return cached;
  }
  try {
    const batch = await fetchTapeFromWorker([symbol]);
    if (batch[symbol]) return batch[symbol]!;
  } catch {
    /* fall through */
  }
  return fetchHistoryAsTape(symbol);
}

const tapeBatchInflight = new Map<string, Promise<Record<string, TapeSeries>>>();

export async function loadTapeBatch(
  symbols: string[],
  opts?: { demo?: boolean },
): Promise<Record<string, TapeSeries>> {
  const unique = [...new Set(symbols.filter(Boolean))];
  const key = `${opts?.demo ? "demo" : "live"}:${unique.slice().sort().join(",")}`;
  const pending = tapeBatchInflight.get(key);
  if (pending) return pending;
  const run = loadTapeBatchUnshared(unique, opts).finally(() => {
    tapeBatchInflight.delete(key);
  });
  tapeBatchInflight.set(key, run);
  return run;
}

async function loadTapeBatchUnshared(
  unique: string[],
  opts?: { demo?: boolean },
): Promise<Record<string, TapeSeries>> {
  const out: Record<string, TapeSeries> = {};
  if (opts?.demo) {
    for (const s of unique) {
      out[s] = buildDemoTape(s);
      MEM.set(s, out[s]!);
    }
    return out;
  }
  const miss: string[] = [];
  for (const s of unique) {
    const mem = MEM.get(s) ?? (await idbGet(s));
    if (mem?.bars?.length) {
      MEM.set(s, mem);
      out[s] = mem;
    } else miss.push(s);
  }
  if (miss.length === 0) return out;
  try {
    const batch = await fetchTapeFromWorker(miss);
    Object.assign(out, batch);
  } catch {
    for (const s of miss) {
      const h = await fetchHistoryAsTape(s);
      if (h) out[s] = h;
    }
  }
  return out;
}
