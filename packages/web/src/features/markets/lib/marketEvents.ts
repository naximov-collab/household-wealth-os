/**
 * Upcoming market events for Review / Scout — earnings (Worker or Demo)
 * plus curated calendar kinds (index inclusion, spin-off, IPO, guidance).
 */

import { useEffect, useState } from "react";
import { currentDate } from "@investment-tracker/core";
import { apiBase } from "@/shared/apiBase";
import curatedCalendar from "../data/market-events.json";

export type CalendarEventKind =
  | "index-inclusion"
  | "spin-off"
  | "ipo"
  | "guidance"
  | "ex-dividend";

export type MarketEventKind = "earnings" | CalendarEventKind;

export type MarketEvent = {
  symbol: string;
  kind: MarketEventKind;
  date: string;
  name: string | null;
  title?: string;
};

type CuratedFile = {
  items?: Array<{
    symbol?: string;
    kind?: string;
    date?: string;
    title?: string;
    detail?: string;
  }>;
};

const CALENDAR_KINDS = new Set<CalendarEventKind>([
  "index-inclusion",
  "spin-off",
  "ipo",
  "guidance",
  "ex-dividend",
]);

function addDaysIso(isoDay: string, days: number): string {
  const t = Date.parse(`${isoDay}T12:00:00Z`);
  if (!Number.isFinite(t)) return isoDay;
  const d = new Date(t + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/** Deterministic Demo earnings so Review is populated offline. */
export function demoEarningsEvents(symbols: string[]): MarketEvent[] {
  const asOf = currentDate();
  const out: MarketEvent[] = [];
  const prefer = ["TSLA", "NVDA", "AVGO", "ASML"];
  const pool = [
    ...prefer.filter((s) => symbols.some((x) => x.toUpperCase() === s)),
    ...symbols.map((s) => s.toUpperCase()),
  ];
  const seen = new Set<string>();
  // First name lands tomorrow so A6 session alerts fire in Demo.
  let offset = 1;
  for (const sym of pool) {
    if (seen.has(sym) || seen.size >= 3) continue;
    seen.add(sym);
    out.push({
      symbol: sym,
      kind: "earnings",
      date: addDaysIso(asOf, offset),
      name: sym,
      title: "Earnings",
    });
    offset += 3;
  }
  return out;
}

export function daysUntilEvent(dateIso: string, asOf = currentDate()): number {
  const a = Date.parse(`${asOf.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${dateIso.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 99;
  return Math.round((b - a) / 86_400_000);
}

function listCuratedCalendar(
  symbols: string[],
  opts?: { withinDays?: number; asOf?: string },
): MarketEvent[] {
  const asOf = (opts?.asOf ?? currentDate()).slice(0, 10);
  const within = opts?.withinDays ?? 45;
  const want = new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean));
  const file = curatedCalendar as CuratedFile;
  const out: MarketEvent[] = [];
  for (const row of file.items ?? []) {
    const symbol = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    const kind = String(row.kind ?? "").trim() as CalendarEventKind;
    const date = String(row.date ?? "").slice(0, 10);
    if (!symbol || !CALENDAR_KINDS.has(kind)) continue;
    if (want.size > 0 && !want.has(symbol)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const days = daysUntilEvent(date, asOf);
    if (days < 0 || days > within) continue;
    out.push({
      symbol,
      kind,
      date,
      name: null,
      title: row.title?.trim() || undefined,
    });
  }
  out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.symbol.localeCompare(b.symbol) ||
      a.kind.localeCompare(b.kind),
  );
  return out;
}

/** Reuse one calendar response across the menu and the page that just opened. */
const EVENTS_CLIENT_TTL_MS = 30 * 60 * 1000;
const eventsInflight = new Map<string, Promise<MarketEvent[]>>();
const eventsMemory = new Map<string, { at: number; rows: MarketEvent[] }>();

function eventsClientKey(kind: string, withinDays: number, symbols = ""): string {
  return `${kind}|${withinDays}|${symbols}`;
}

function readEventsMemory(key: string): MarketEvent[] | null {
  const hit = eventsMemory.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > EVENTS_CLIENT_TTL_MS) {
    eventsMemory.delete(key);
    return null;
  }
  return hit.rows;
}

function shareEventsFetch(
  key: string,
  load: () => Promise<{ rows: MarketEvent[]; remember: boolean }>,
): Promise<MarketEvent[]> {
  const cached = readEventsMemory(key);
  if (cached) return Promise.resolve(cached);
  const pending = eventsInflight.get(key);
  if (pending) return pending;
  const run = load()
    .then(({ rows, remember }) => {
      if (remember) eventsMemory.set(key, { at: Date.now(), rows });
      return rows;
    })
    .finally(() => {
      eventsInflight.delete(key);
    });
  eventsInflight.set(key, run);
  return run;
}

async function fetchMarketEventsUnshared(
  uniq: string[],
  withinDays: number,
): Promise<{ rows: MarketEvent[]; remember: boolean }> {
  const q = new URLSearchParams({
    symbols: uniq.slice(0, 20).join(","),
    withinDays: String(withinDays),
  });
  let remote: MarketEvent[] = [];
  let remember = false;
  try {
    const res = await fetch(`${apiBase()}/api/events?${q}`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      remember = true;
      const data = (await res.json()) as { events?: MarketEvent[] };
      remote = data.events ?? [];
    }
  } catch {
    remote = [];
  }
  const localCal = listCuratedCalendar(uniq, { withinDays });
  const seen = new Set(
    remote.map((e) => `${e.kind}:${e.symbol}:${e.date}`),
  );
  const merged = [...remote];
  for (const row of localCal) {
    const key = `${row.kind}:${row.symbol}:${row.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
  merged.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.symbol.localeCompare(b.symbol) ||
      a.kind.localeCompare(b.kind),
  );
  return { rows: merged, remember };
}

export async function fetchMarketEvents(
  symbols: string[],
  opts?: { withinDays?: number },
): Promise<MarketEvent[]> {
  const uniq = [
    ...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  ].sort();
  if (uniq.length === 0) return [];
  const withinDays = opts?.withinDays ?? 45;
  const key = eventsClientKey(
    "symbols",
    withinDays,
    uniq.slice(0, 20).join(","),
  );
  return shareEventsFetch(key, () =>
    fetchMarketEventsUnshared(uniq, withinDays),
  );
}

/** Curated calendar from the Worker (no symbol filter) — Scout Live overlay. */
export async function fetchCuratedMarketEvents(opts?: {
  withinDays?: number;
}): Promise<MarketEvent[]> {
  const withinDays = opts?.withinDays ?? 45;
  return shareEventsFetch(eventsClientKey("curated", withinDays), () =>
    fetchCuratedMarketEventsUnshared(withinDays),
  );
}

async function fetchCuratedMarketEventsUnshared(
  withinDays: number,
): Promise<{ rows: MarketEvent[]; remember: boolean }> {
  const q = new URLSearchParams({ withinDays: String(withinDays) });
  try {
    const res = await fetch(`${apiBase()}/api/events?${q}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return { rows: listCuratedCalendar([], { withinDays }), remember: false };
    }
    const data = (await res.json()) as { events?: MarketEvent[] };
    const remote = (data.events ?? []).filter((e) =>
      (CALENDAR_KINDS as Set<string>).has(e.kind),
    );
    if (remote.length > 0) return { rows: remote, remember: true };
    return { rows: listCuratedCalendar([], { withinDays }), remember: true };
  } catch {
    return { rows: listCuratedCalendar([], { withinDays }), remember: false };
  }
}

export function useMarketEvents(
  symbols: string[],
  isDemo: boolean,
): { events: MarketEvent[]; loading: boolean } {
  const key = [
    ...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  ]
    .sort()
    .join(",");
  const [events, setEvents] = useState<MarketEvent[]>(() => {
    const list = key ? key.split(",") : [];
    if (!isDemo) return [];
    return [
      ...demoEarningsEvents(list),
      ...listCuratedCalendar(list, { withinDays: 45 }),
    ];
  });
  const [loading, setLoading] = useState(!isDemo && key.length > 0);

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (isDemo) {
      setEvents([
        ...demoEarningsEvents(list),
        ...listCuratedCalendar(list, { withinDays: 45 }),
      ]);
      setLoading(false);
      return;
    }
    if (list.length === 0) {
      setEvents([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchMarketEvents(list)
      .then((rows) => {
        if (!cancelled) setEvents(rows);
      })
      .catch(() => {
        if (!cancelled) {
          setEvents(listCuratedCalendar(list, { withinDays: 45 }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo, key]);

  return { events, loading };
}
