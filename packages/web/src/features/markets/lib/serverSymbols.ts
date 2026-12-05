/**
 * Sync household Yahoo symbols to the Worker tape registry (A0).
 */

import { apiBase } from "@/shared/apiBase";
import type { SymbolSource } from "@/features/markets/lib/symbolSyncTypes";

export type { SymbolSource };

export async function syncServerSymbols(
  entries: Array<{ symbol: string; source: SymbolSource }>,
): Promise<void> {
  if (entries.length === 0) return;
  const res = await fetch(`${apiBase()}/api/symbols`, {
    method: "PUT",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ symbols: entries }),
  });
  if (!res.ok) throw new Error(`symbols sync HTTP ${res.status}`);
}

export type ListedSymbol = {
  symbol: string;
  source: SymbolSource;
  updatedAt: string;
};

export async function fetchServerSymbols(): Promise<ListedSymbol[]> {
  const res = await fetch(`${apiBase()}/api/symbols`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`symbols HTTP ${res.status}`);
  const data = (await res.json()) as { symbols?: ListedSymbol[] };
  return data.symbols ?? [];
}

export type SearchHit = {
  symbol: string;
  name: string;
  exchange: string;
  quoteType: string;
};

export async function searchSymbols(q: string): Promise<SearchHit[]> {
  const query = q.trim();
  if (query.length < 1) return [];
  const res = await fetch(
    `${apiBase()}/api/search?q=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { hits?: SearchHit[] };
  return data.hits ?? [];
}

export type FundValVsOwnRow = {
  key: string;
  current: number;
  percentile: number;
  sampleSize: number;
  band: string;
  label: string;
};

export type FundamentalsPayload = {
  symbol: string;
  name: string | null;
  currency: string | null;
  growthProxy: number | null;
  qualityProxy: number | null;
  forwardPe: number | null;
  trailingPe: number | null;
  pegRatio: number | null;
  revenueGrowth: number | null;
  profitMargins: number | null;
  fcfMargin: number | null;
  earningsDate: string | null;
  exDividendDate: string | null;
  rsi: number | null;
  drawdownFromHigh: number | null;
  summaryOnly: boolean;
  vsOwnHistory: FundValVsOwnRow[];
  fundValScore: number | null;
  asOf: string;
};

export async function fetchFundamentals(
  symbol: string,
): Promise<FundamentalsPayload | null> {
  const res = await fetch(
    `${apiBase()}/api/fundamentals?symbol=${encodeURIComponent(symbol)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) return null;
  return (await res.json()) as FundamentalsPayload;
}
