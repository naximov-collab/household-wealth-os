/**
 * Instrument master in D1 — exchange, currency, sector from Yahoo chart meta.
 */

import { fetchYahooInstrument, isYahooSymbol } from "./yahoo";

export type InstrumentRow = {
  symbol: string;
  name: string | null;
  exchange: string | null;
  currency: string | null;
  quoteType: string | null;
  sector: string | null;
  updatedAt: string;
};

export async function readInstrument(
  db: D1Database,
  symbol: string,
): Promise<InstrumentRow | null> {
  if (!isYahooSymbol(symbol)) return null;
  const row = await db
    .prepare(
      `SELECT symbol, name, exchange, currency, quote_type, sector, updated_at
       FROM instruments WHERE symbol = ?`,
    )
    .bind(symbol)
    .first<{
      symbol: string;
      name: string | null;
      exchange: string | null;
      currency: string | null;
      quote_type: string | null;
      sector: string | null;
      updated_at: string;
    }>();
  if (!row) return null;
  return {
    symbol: row.symbol,
    name: row.name,
    exchange: row.exchange,
    currency: row.currency,
    quoteType: row.quote_type,
    sector: row.sector,
    updatedAt: row.updated_at,
  };
}

export async function upsertInstrument(
  db: D1Database,
  row: Omit<InstrumentRow, "updatedAt"> & { updatedAt?: string },
): Promise<InstrumentRow> {
  const updatedAt = row.updatedAt ?? new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO instruments (symbol, name, exchange, currency, quote_type, sector, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(symbol) DO UPDATE SET
         name = COALESCE(excluded.name, instruments.name),
         exchange = COALESCE(excluded.exchange, instruments.exchange),
         currency = COALESCE(excluded.currency, instruments.currency),
         quote_type = COALESCE(excluded.quote_type, instruments.quote_type),
         sector = COALESCE(excluded.sector, instruments.sector),
         updated_at = excluded.updated_at`,
    )
    .bind(
      row.symbol,
      row.name,
      row.exchange,
      row.currency,
      row.quoteType,
      row.sector,
      updatedAt,
    )
    .run();
  return {
    symbol: row.symbol,
    name: row.name,
    exchange: row.exchange,
    currency: row.currency,
    quoteType: row.quoteType,
    sector: row.sector,
    updatedAt,
  };
}

/** Read D1 first; on miss fetch Yahoo and cache for seven days (route TTL). */
export async function getOrFetchInstrument(
  db: D1Database,
  symbol: string,
): Promise<InstrumentRow | null> {
  if (!isYahooSymbol(symbol)) return null;
  const cached = await readInstrument(db, symbol);
  if (cached) {
    const age = Date.now() - Date.parse(cached.updatedAt);
    if (Number.isFinite(age) && age < 7 * 86_400_000) return cached;
  }
  const fetched = await fetchYahooInstrument(symbol);
  if (!fetched) return cached;
  return upsertInstrument(db, {
    symbol: fetched.symbol,
    name: fetched.name,
    exchange: fetched.exchange,
    currency: fetched.currency,
    quoteType: fetched.quoteType,
    sector: fetched.sector,
  });
}
