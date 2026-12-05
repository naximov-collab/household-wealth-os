/**
 * Ten years of weekly closes and the dividends paid, per ticker, from the
 * Worker's `/api/history` (cached there for hours). The daily tape covers five
 * years; this covers everything older: trades from 2019–2021, closed
 * positions, and the benchmark funds since the first trade.
 *
 * Bars are shaped like the daily tape (`[day, close, close, close, close, 0]`)
 * so they can sit in front of it.
 */

import type { DailyBar } from "@investment-tracker/engine";
import { apiBase } from "@/shared/apiBase";

export type LongHistory = {
  bars: DailyBar[];
  dividends: Array<{ date: string; amount: number }>;
  currency: string | null;
};

/** Requests in flight at once: polite to the Worker and Yahoo behind it. */
const CONCURRENCY = 4;

const memory = new Map<string, Promise<LongHistory | null>>();

function dayOf(unixSec: number, gmtoffset: number): string {
  const d = new Date((unixSec + gmtoffset) * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** Parse the Worker's history body; null when it has no usable closes. */
export function parseLongHistory(data: {
  points?: Array<[number, number]>;
  dividends?: Array<[number, number]>;
  gmtoffset?: number;
  currency?: string | null;
}): LongHistory | null {
  const offset = data.gmtoffset ?? 0;
  const bars: DailyBar[] = [];
  for (const [t, close] of data.points ?? []) {
    if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) continue;
    bars.push([dayOf(t, offset), close, close, close, close, 0]);
  }
  if (bars.length === 0) return null;
  const dividends = (data.dividends ?? [])
    .filter(([t, a]) => Number.isFinite(t) && Number.isFinite(a) && a > 0)
    .map(([t, amount]) => ({ date: dayOf(t, offset), amount }));
  return { bars, dividends, currency: data.currency ?? null };
}

function fetchOne(symbol: string): Promise<LongHistory | null> {
  const hit = memory.get(symbol);
  if (hit) return hit;
  const run = fetch(`${apiBase()}/api/history?symbol=${encodeURIComponent(symbol)}&range=10y&interval=1wk&div=1`, {
    headers: { Accept: "application/json" },
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => (data ? parseLongHistory(data) : null))
    .catch(() => null);
  memory.set(symbol, run);
  // A failed fetch may be retried later in the session.
  void run.then((v) => {
    if (!v) memory.delete(symbol);
  });
  return run;
}

/** Long histories for many tickers; a ticker with none is left out. */
export async function loadLongHistory(symbols: readonly string[]): Promise<Record<string, LongHistory>> {
  const queue = [...new Set(symbols.filter(Boolean))];
  const out: Record<string, LongHistory> = {};
  const worker = async () => {
    for (let s = queue.shift(); s != null; s = queue.shift()) {
      const h = await fetchOne(s);
      if (h) out[s] = h;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return out;
}

/** Weekly bars before the daily tape starts, then the daily tape. */
export function joinHistory(long: DailyBar[] | undefined, daily: DailyBar[] | undefined): DailyBar[] {
  if (!daily?.length) return long ?? [];
  if (!long?.length) return daily;
  const first = daily[0]![0];
  return [...long.filter((b) => b[0] < first), ...daily];
}

/**
 * Closes with dividends reinvested on their pay date, so a fund's history is
 * its total return. Scaled to the first close.
 */
export function totalReturnSeries(h: LongHistory): Array<{ date: string; price: number }> {
  const divs = [...h.dividends].sort((a, b) => a.date.localeCompare(b.date));
  let k = 0;
  let factor = 1;
  const out: Array<{ date: string; price: number }> = [];
  let prevClose: number | null = null;
  for (const b of h.bars) {
    const close = b[4];
    while (k < divs.length && divs[k]!.date <= b[0]) {
      if (prevClose != null && prevClose > 0) factor *= 1 + divs[k]!.amount / prevClose;
      k += 1;
    }
    out.push({ date: b[0], price: close * factor });
    prevClose = close;
  }
  return out;
}
