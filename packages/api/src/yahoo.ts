interface Quote {
  symbol: string;
  price: number;
  currency: string | null;
  asOf: string;
}

const CHART_MAX_BYTES = 262_144;
const SPARK_MAX_BYTES = 524_288;
const QUOTE_TTL_MS = 120_000;

type MemHit<T> = { value: T; exp: number };

const quoteMem = new Map<string, MemHit<Quote>>();
let fxMem: MemHit<{ usdGbp: number; eurGbp: number }> | null = null;

export function resetYahooMemCache(): void {
  quoteMem.clear();
  fxMem = null;
}

/** Tickers like VWRL.L, BRK-B, USDGBP=X, ^GSPC. Reject anything else. */
export function isYahooSymbol(symbol: string): boolean {
  return /^[A-Za-z0-9^][A-Za-z0-9.^_=/-]{0,31}$/.test(symbol);
}

function remember(symbol: string, quote: Quote): void {
  quoteMem.set(symbol, { value: quote, exp: Date.now() + QUOTE_TTL_MS });
}

function memQuote(symbol: string): Quote | null {
  const hit = quoteMem.get(symbol);
  if (!hit || hit.exp <= Date.now()) return null;
  return hit.value;
}

function quoteFromMeta(
  symbol: string,
  meta:
    | {
        regularMarketPrice?: number;
        previousClose?: number;
        currency?: string;
        symbol?: string;
      }
    | undefined,
): Quote | null {
  if (!meta) return null;
  const price = meta.regularMarketPrice ?? meta.previousClose;
  if (price == null || !Number.isFinite(price)) return null;
  return {
    symbol: meta.symbol ?? symbol,
    price,
    currency: meta.currency ?? null,
    asOf: new Date().toISOString(),
  };
}

async function readCapped(
  res: Response,
  maxBytes: number,
): Promise<string | null> {
  const announced = Number(res.headers.get("content-length") ?? "0");
  if (Number.isFinite(announced) && announced > maxBytes) return null;
  const raw = await res.text();
  if (raw.length > maxBytes) return null;
  return raw;
}

async function fetchYahooChart(symbol: string): Promise<Quote | null> {
  if (!isYahooSymbol(symbol)) return null;
  // Price from meta only — 1d keeps Yahoo bodies small (CPU + bandwidth).
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const raw = await readCapped(res, CHART_MAX_BYTES);
  if (raw == null) return null;
  let data: {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          previousClose?: number;
          currency?: string;
          symbol?: string;
        };
      }>;
    };
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return null;
  }
  return quoteFromMeta(symbol, data.chart?.result?.[0]?.meta);
}

/** One Yahoo subrequest for many tickers; falls back to per-symbol chart. */
async function fetchYahooSpark(
  symbols: string[],
): Promise<Record<string, Quote> | null> {
  const clean = symbols.filter(isYahooSymbol);
  if (clean.length === 0) return {};
  const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${encodeURIComponent(clean.join(","))}&range=1d&interval=1d`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const raw = await readCapped(res, SPARK_MAX_BYTES);
  if (raw == null) return null;
  let data: {
    spark?: {
      result?: Array<{
        symbol?: string;
        response?: Array<{
          meta?: {
            regularMarketPrice?: number;
            previousClose?: number;
            currency?: string;
            symbol?: string;
          };
        }>;
      }>;
    };
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return null;
  }
  const out: Record<string, Quote> = {};
  for (const row of data.spark?.result ?? []) {
    const requested = typeof row.symbol === "string" ? row.symbol : "";
    const q = quoteFromMeta(requested, row.response?.[0]?.meta);
    if (!q) continue;
    if (requested) out[requested] = q;
    if (q.symbol && q.symbol !== requested) out[q.symbol] = q;
  }
  return out;
}

export async function fetchYahooQuote(symbol: string): Promise<Quote | null> {
  const cached = memQuote(symbol);
  if (cached) return cached;
  const q = await fetchYahooChart(symbol);
  if (q) {
    remember(symbol, q);
    if (q.symbol !== symbol) remember(q.symbol, q);
  }
  return q;
}

async function mapPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let next = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (next < items.length) {
        const idx = next++;
        await fn(items[idx]!);
      }
    },
  );
  await Promise.all(workers);
}

/** Cached quotes + one spark (or chart fan-out) for misses. */
export async function fetchYahooQuotes(
  symbols: string[],
  concurrency = 8,
): Promise<Record<string, Quote>> {
  const unique = [...new Set(symbols.filter(isYahooSymbol))];
  const out: Record<string, Quote> = {};
  const miss: string[] = [];
  for (const sym of unique) {
    const hit = memQuote(sym);
    if (hit) out[sym] = hit;
    else miss.push(sym);
  }
  if (miss.length === 0) return out;

  if (miss.length > 1) {
    const batch = await fetchYahooSpark(miss);
    if (batch) {
      for (const [k, q] of Object.entries(batch)) {
        remember(k, q);
        out[k] = q;
      }
    }
  }

  const still = miss.filter((s) => !out[s]);
  await mapPool(still, concurrency, async (sym) => {
    const q = await fetchYahooChart(sym);
    if (!q) return;
    remember(sym, q);
    if (q.symbol !== sym) remember(q.symbol, q);
    out[sym] = q;
  });
  return out;
}

/** Ranges the history route accepts — bounded so a body never nears the cap. */
/** 10y is for weekly look-backs (trade history, total-return benchmarks). */
const HISTORY_RANGES = ["1y", "2y", "5y", "10y"] as const;
/** `1d` is the equity tape; `1wk`/`1mo` remain for crypto valuation history. */
const HISTORY_INTERVALS = ["1d", "1wk", "1mo"] as const;
type HistoryRange = (typeof HISTORY_RANGES)[number];
type HistoryInterval = (typeof HISTORY_INTERVALS)[number];

/** Daily OHLCV bodies are larger than weekly closes — still under the response budget. */
const DAILY_CHART_MAX_BYTES = 524_288;

export function isHistoryRange(v: string): v is HistoryRange {
  return (HISTORY_RANGES as readonly string[]).includes(v);
}

export function isHistoryInterval(v: string): v is HistoryInterval {
  return (HISTORY_INTERVALS as readonly string[]).includes(v);
}

interface History {
  symbol: string;
  currency: string | null;
  /** Exchange UTC offset in seconds — candles are stamped at local midnight. */
  gmtoffset: number;
  /** `[unixSeconds, close]`, gaps (null closes) already dropped. */
  points: Array<[number, number]>;
  /** `[unixSeconds, amount per share]`, oldest first; only when asked for. */
  dividends?: Array<[number, number]>;
  asOf: string;
}

/** Compact daily bar: ISO day, open, high, low, close, volume. */
export type DailyBar = [string, number, number, number, number, number];

interface DailyBars {
  symbol: string;
  currency: string | null;
  gmtoffset: number;
  bars: DailyBar[];
  asOf: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Calendar day on the exchange clock for a Yahoo candle stamp. */
export function candleDay(unixSec: number, gmtoffsetSec: number): string {
  const local = new Date((unixSec + gmtoffsetSec) * 1000);
  return `${local.getUTCFullYear()}-${pad2(local.getUTCMonth() + 1)}-${pad2(local.getUTCDate())}`;
}

type YahooChartResult = {
  meta?: { currency?: string; symbol?: string; gmtoffset?: number };
  timestamp?: Array<number | null>;
  events?: { dividends?: Record<string, { amount?: number; date?: number }> };
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      close?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
  };
};

async function fetchYahooChartRaw(
  symbol: string,
  range: HistoryRange,
  interval: HistoryInterval,
  maxBytes: number,
  withDividends = false,
): Promise<YahooChartResult | null> {
  if (!isYahooSymbol(symbol)) return null;
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}` +
    (withDividends ? "&events=div" : "");
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const raw = await readCapped(res, maxBytes);
  if (raw == null) return null;
  let data: { chart?: { result?: YahooChartResult[] } };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return null;
  }
  return data.chart?.result?.[0] ?? null;
}

/**
 * Closes at `interval`. 5y × 1wk is ~30 KB from Yahoo; 5y × 1d is larger but
 * still returned as compact `[t, close]` pairs for crypto and benchmarks.
 */
/** Dividends Yahoo lists for the range, `[unixSeconds, amount]` oldest first. */
function dividendsOf(result: YahooChartResult): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const d of Object.values(result.events?.dividends ?? {})) {
    if (d && Number.isFinite(d.date) && Number.isFinite(d.amount) && (d.amount ?? 0) > 0) out.push([d.date as number, d.amount as number]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

export async function fetchYahooHistory(
  symbol: string,
  range: HistoryRange,
  interval: HistoryInterval,
  opts: { dividends?: boolean } = {},
): Promise<History | null> {
  const maxBytes =
    interval === "1d" ? DAILY_CHART_MAX_BYTES : CHART_MAX_BYTES;
  const result = await fetchYahooChartRaw(symbol, range, interval, maxBytes, opts.dividends === true);
  if (!result) return null;
  const stamps = result.timestamp ?? [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const points: Array<[number, number]> = [];
  for (let i = 0; i < stamps.length; i++) {
    const t = stamps[i];
    const close = closes[i];
    if (t == null || close == null || !Number.isFinite(close) || close <= 0) continue;
    points.push([t, close]);
  }
  if (points.length === 0) return null;
  return {
    symbol: result.meta?.symbol ?? symbol,
    currency: result.meta?.currency ?? null,
    gmtoffset: result.meta?.gmtoffset ?? 0,
    points,
    ...(opts.dividends ? { dividends: dividendsOf(result) } : {}),
    asOf: new Date().toISOString(),
  };
}

/** Daily OHLCV for the D1 tape. Volume may be 0 when Yahoo omits it. */
export async function fetchYahooDailyBars(
  symbol: string,
  range: HistoryRange = "5y",
): Promise<DailyBars | null> {
  const result = await fetchYahooChartRaw(
    symbol,
    range,
    "1d",
    DAILY_CHART_MAX_BYTES,
  );
  if (!result) return null;
  const gmtoffset = result.meta?.gmtoffset ?? 0;
  const stamps = result.timestamp ?? [];
  const q = result.indicators?.quote?.[0];
  const opens = q?.open ?? [];
  const highs = q?.high ?? [];
  const lows = q?.low ?? [];
  const closes = q?.close ?? [];
  const volumes = q?.volume ?? [];
  const bars: DailyBar[] = [];
  for (let i = 0; i < stamps.length; i++) {
    const t = stamps[i];
    const close = closes[i];
    if (t == null || close == null || !Number.isFinite(close) || close <= 0) continue;
    const open = opens[i];
    const high = highs[i];
    const low = lows[i];
    const vol = volumes[i];
    const o =
      open != null && Number.isFinite(open) && open > 0 ? open : close;
    const h =
      high != null && Number.isFinite(high) && high > 0
        ? high
        : Math.max(o, close);
    const l =
      low != null && Number.isFinite(low) && low > 0
        ? low
        : Math.min(o, close);
    const v =
      vol != null && Number.isFinite(vol) && vol >= 0 ? Math.round(vol) : 0;
    bars.push([candleDay(t, gmtoffset), o, h, l, close, v]);
  }
  if (bars.length === 0) return null;
  return {
    symbol: result.meta?.symbol ?? symbol,
    currency: result.meta?.currency ?? null,
    gmtoffset,
    bars,
    asOf: new Date().toISOString(),
  };
}

export async function fetchFx(): Promise<{ usdGbp: number; eurGbp: number }> {
  if (fxMem && fxMem.exp > Date.now()) return fxMem.value;
  const quotes = await fetchYahooQuotes(["USDGBP=X", "EURGBP=X"]);
  const fx = {
    usdGbp: quotes["USDGBP=X"]?.price ?? 0.75,
    eurGbp: quotes["EURGBP=X"]?.price ?? 0.85,
  };
  fxMem = { value: fx, exp: Date.now() + QUOTE_TTL_MS };
  return fx;
}

const SEARCH_MAX_BYTES = 65_536;

export type SearchHit = {
  symbol: string;
  name: string;
  exchange: string;
  quoteType: string;
};

/** Yahoo symbol search — name or ticker fragment → tradeable symbols. */
export async function fetchYahooSearch(q: string): Promise<SearchHit[]> {
  const query = q.trim();
  if (query.length < 1 || query.length > 64) return [];
  const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0&listsCount=0`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return [];
  const raw = await readCapped(res, SEARCH_MAX_BYTES);
  if (raw == null) return [];
  let data: {
    quotes?: Array<{
      symbol?: string;
      shortname?: string;
      longname?: string;
      exchange?: string;
      quoteType?: string;
    }>;
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return [];
  }
  const out: SearchHit[] = [];
  for (const row of data.quotes ?? []) {
    const symbol = row.symbol?.trim();
    if (!symbol || !isYahooSymbol(symbol)) continue;
    const quoteType = row.quoteType ?? "EQUITY";
    if (quoteType === "MUTUALFUND" || quoteType === "CRYPTOCURRENCY") continue;
    out.push({
      symbol,
      name: row.shortname ?? row.longname ?? symbol,
      exchange: row.exchange ?? "",
      quoteType,
    });
  }
  return out;
}

export type YahooInstrument = {
  symbol: string;
  name: string | null;
  exchange: string | null;
  currency: string | null;
  quoteType: string | null;
  sector: string | null;
};

/** Lightweight instrument meta from Yahoo chart endpoint. */
export async function fetchYahooInstrument(
  symbol: string,
): Promise<YahooInstrument | null> {
  if (!isYahooSymbol(symbol)) return null;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const raw = await readCapped(res, CHART_MAX_BYTES);
  if (raw == null) return null;
  let data: {
    chart?: {
      result?: Array<{
        meta?: {
          symbol?: string;
          currency?: string;
          exchangeName?: string;
          instrumentType?: string;
          longName?: string;
          shortName?: string;
        };
      }>;
    };
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return null;
  }
  const meta = data.chart?.result?.[0]?.meta;
  if (!meta?.symbol) return null;
  return {
    symbol: meta.symbol,
    name: meta.longName ?? meta.shortName ?? null,
    exchange: meta.exchangeName ?? null,
    currency: meta.currency ?? null,
    quoteType: meta.instrumentType ?? null,
    sector: null,
  };
}

/** Quote summary fields for fundamentals card (best-effort). */
export type YahooFundamentals = {
  symbol: string;
  name: string | null;
  currency: string | null;
  trailingPe: number | null;
  forwardPe: number | null;
  pegRatio: number | null;
  revenueGrowth: number | null;
  profitMargins: number | null;
  /** Free cash flow / revenue when both prints exist. */
  fcfMargin: number | null;
  marketCap: number | null;
  earningsDate: string | null;
  exDividendDate: string | null;
  asOf: string;
};

export async function fetchYahooFundamentals(
  symbol: string,
): Promise<YahooFundamentals | null> {
  if (!isYahooSymbol(symbol)) return null;
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=summaryDetail,defaultKeyStatistics,financialData,calendarEvents`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const raw = await readCapped(res, SPARK_MAX_BYTES);
  if (raw == null) return null;
  let data: {
    quoteSummary?: {
      result?: Array<{
        summaryDetail?: {
          trailingPE?: { raw?: number };
          forwardPE?: { raw?: number };
          exDividendDate?: { raw?: number };
        };
        defaultKeyStatistics?: {
          pegRatio?: { raw?: number };
        };
        financialData?: {
          revenueGrowth?: { raw?: number };
          profitMargins?: { raw?: number };
          freeCashflow?: { raw?: number };
          totalRevenue?: { raw?: number };
        };
        calendarEvents?: {
          earnings?: { earningsDate?: Array<{ raw?: number }> };
          exDividendDate?: { raw?: number };
        };
        price?: {
          shortName?: string;
          longName?: string;
          currency?: string;
        };
      }>;
    };
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return null;
  }
  const row = data.quoteSummary?.result?.[0];
  if (!row) return null;
  const earnRaw = row.calendarEvents?.earnings?.earningsDate?.[0]?.raw;
  const earningsDate =
    earnRaw != null && Number.isFinite(earnRaw)
      ? new Date(earnRaw * 1000).toISOString().slice(0, 10)
      : null;
  const exRaw =
    row.calendarEvents?.exDividendDate?.raw ??
    row.summaryDetail?.exDividendDate?.raw;
  const exDividendDate =
    exRaw != null && Number.isFinite(exRaw)
      ? new Date(exRaw * 1000).toISOString().slice(0, 10)
      : null;
  const fcf = row.financialData?.freeCashflow?.raw;
  const rev = row.financialData?.totalRevenue?.raw;
  const fcfMargin =
    fcf != null &&
    rev != null &&
    Number.isFinite(fcf) &&
    Number.isFinite(rev) &&
    rev !== 0
      ? fcf / rev
      : null;
  const inst = await fetchYahooInstrument(symbol);
  return {
    symbol: inst?.symbol ?? symbol,
    name: inst?.name ?? row.price?.longName ?? row.price?.shortName ?? null,
    currency: inst?.currency ?? row.price?.currency ?? null,
    trailingPe: row.summaryDetail?.trailingPE?.raw ?? null,
    forwardPe: row.summaryDetail?.forwardPE?.raw ?? null,
    pegRatio: row.defaultKeyStatistics?.pegRatio?.raw ?? null,
    revenueGrowth: row.financialData?.revenueGrowth?.raw ?? null,
    profitMargins: row.financialData?.profitMargins?.raw ?? null,
    fcfMargin,
    marketCap: null,
    earningsDate,
    exDividendDate,
    asOf: new Date().toISOString(),
  };
}

/** Earnings + ex-dividend calendar days — one Yahoo request, no instrument follow-up. */
export async function fetchYahooEarningsDate(
  symbol: string,
): Promise<{
  symbol: string;
  earningsDate: string | null;
  exDividendDate: string | null;
  name: string | null;
} | null> {
  if (!isYahooSymbol(symbol)) return null;
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=calendarEvents,price`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  const raw = await readCapped(res, SPARK_MAX_BYTES);
  if (raw == null) return null;
  let data: {
    quoteSummary?: {
      result?: Array<{
        calendarEvents?: {
          earnings?: { earningsDate?: Array<{ raw?: number }> };
          exDividendDate?: { raw?: number };
        };
        price?: { shortName?: string; longName?: string };
      }>;
    };
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return null;
  }
  const row = data.quoteSummary?.result?.[0];
  if (!row) return null;
  const earnRaw = row.calendarEvents?.earnings?.earningsDate?.[0]?.raw;
  const earningsDate =
    earnRaw != null && Number.isFinite(earnRaw)
      ? new Date(earnRaw * 1000).toISOString().slice(0, 10)
      : null;
  const exRaw = row.calendarEvents?.exDividendDate?.raw;
  const exDividendDate =
    exRaw != null && Number.isFinite(exRaw)
      ? new Date(exRaw * 1000).toISOString().slice(0, 10)
      : null;
  if (earningsDate == null && exDividendDate == null) return null;
  return {
    symbol: symbol.toUpperCase(),
    earningsDate,
    exDividendDate,
    name: row.price?.longName ?? row.price?.shortName ?? null,
  };
}
