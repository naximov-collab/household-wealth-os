/**
 * Market calendar — earnings (Yahoo) plus curated corporate events
 * (index inclusion, spin-off, IPO, guidance) from market-events.json.
 */

import marketEventsFile from "../data/market-events.json";
import { fetchYahooEarningsDate, isYahooSymbol } from "./yahoo";

export type MarketEventKind =
  | "earnings"
  | "ex-dividend"
  | "index-inclusion"
  | "spin-off"
  | "ipo"
  | "guidance";

export type MarketEvent = {
  symbol: string;
  kind: MarketEventKind;
  /** ISO calendar day. */
  date: string;
  name: string | null;
  title?: string;
  detail?: string;
};

type CalendarFile = {
  asOf?: string;
  items?: Array<{
    symbol?: string;
    kind?: string;
    date?: string;
    title?: string;
    detail?: string;
  }>;
};

const EVENTS_CONCURRENCY = 4;
const SYMBOLS_MAX = 20;

const KIND_SET = new Set<MarketEventKind>([
  "earnings",
  "ex-dividend",
  "index-inclusion",
  "spin-off",
  "ipo",
  "guidance",
]);

export function parseEventSymbols(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(isYahooSymbol),
    ),
  ].slice(0, SYMBOLS_MAX);
}

export function daysUntil(dateIso: string, asOfIso: string): number | null {
  const day = dateIso.slice(0, 10);
  const asOf = asOfIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    return null;
  }
  const a = Date.parse(`${asOf}T12:00:00Z`);
  const b = Date.parse(`${day}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

function readCalendarEvents(): MarketEvent[] {
  const file = marketEventsFile as CalendarFile;
  const out: MarketEvent[] = [];
  for (const row of file.items ?? []) {
    const symbol = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    const kind = String(row.kind ?? "").trim() as MarketEventKind;
    const date = String(row.date ?? "").slice(0, 10);
    if (!symbol || !KIND_SET.has(kind) || kind === "earnings") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({
      symbol,
      kind,
      date,
      name: null,
      title: row.title?.trim() || undefined,
      detail: row.detail?.trim() || undefined,
    });
  }
  return out;
}

/** Calendar rows for the requested symbols inside the window (no Yahoo). */
export function calendarEventsForSymbols(
  symbols: string[],
  opts?: { withinDays?: number; asOf?: string },
): MarketEvent[] {
  const asOf = opts?.asOf ?? new Date().toISOString();
  const within = Math.max(1, Math.min(90, opts?.withinDays ?? 30));
  const want = new Set(symbols.map((s) => s.toUpperCase()));
  return readCalendarEvents().filter((e) => {
    if (want.size > 0 && !want.has(e.symbol)) return false;
    const days = daysUntil(e.date, asOf);
    return days != null && days >= 0 && days <= within;
  });
}

/** Full curated calendar filtered by window (Scout overlay). */
export function listCalendarEvents(opts?: {
  withinDays?: number;
  asOf?: string;
}): MarketEvent[] {
  const asOf = opts?.asOf ?? new Date().toISOString();
  const within = Math.max(1, Math.min(90, opts?.withinDays ?? 45));
  return readCalendarEvents().filter((e) => {
    const days = daysUntil(e.date, asOf);
    return days != null && days >= 0 && days <= within;
  });
}

export async function buildMarketEvents(
  symbols: string[],
  opts?: { withinDays?: number; asOf?: string },
): Promise<{ events: MarketEvent[]; asOf: string }> {
  const asOf = opts?.asOf ?? new Date().toISOString();
  const within = Math.max(1, Math.min(60, opts?.withinDays ?? 14));
  const events: MarketEvent[] = [];

  for (let i = 0; i < symbols.length; i += EVENTS_CONCURRENCY) {
    const batch = symbols.slice(i, i + EVENTS_CONCURRENCY);
    const rows = await Promise.all(
      batch.map(async (symbol) => {
        const fund = await fetchYahooEarningsDate(symbol);
        if (!fund) return [] as MarketEvent[];
        const out: MarketEvent[] = [];
        if (fund.earningsDate) {
          const days = daysUntil(fund.earningsDate, asOf);
          if (days != null && days >= 0 && days <= within) {
            out.push({
              symbol: fund.symbol,
              kind: "earnings",
              date: fund.earningsDate,
              name: fund.name,
              title: "Earnings",
            });
          }
        }
        if (fund.exDividendDate) {
          const days = daysUntil(fund.exDividendDate, asOf);
          if (days != null && days >= 0 && days <= within) {
            out.push({
              symbol: fund.symbol,
              kind: "ex-dividend",
              date: fund.exDividendDate,
              name: fund.name,
              title: "Ex-dividend",
            });
          }
        }
        return out;
      }),
    );
    for (const row of rows) events.push(...row);
  }

  for (const cal of calendarEventsForSymbols(symbols, {
    withinDays: within,
    asOf,
  })) {
    events.push(cal);
  }

  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.symbol.localeCompare(b.symbol) ||
      a.kind.localeCompare(b.kind),
  );
  return { events, asOf };
}

/** @deprecated Prefer buildMarketEvents */
export const buildEarningsEvents = buildMarketEvents;
