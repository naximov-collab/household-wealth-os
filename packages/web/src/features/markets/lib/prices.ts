import {
  localPriceToGbp,
  type FxRates,
  type TickerMeta,
} from "@investment-tracker/shared";
import {
  applyHoldingSizeOverride,
  overridesByKey,
  resolveHoldingTickerMeta,
  type HoldingOverride,
  type HoldingOverridesFile,
} from "@/features/markets/lib/holdingOverrides";
import { holdingKey, type TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import { apiBase } from "@/shared/apiBase";

export interface Quote {
  symbol: string;
  price: number;
  currency: string | null;
  asOf: string;
}

export interface PriceBook {
  asOf: string;
  fx: FxRates;
  /** ticker → local quote */
  byTicker: Record<string, Quote>;
  /** owner|account|stock → £ per share */
  gbpPerShare: Record<string, number>;
  /** owner|account|stock → market value £ */
  marketValues: Record<string, number>;
  missing: string[];
  errors: string[];
}

const DEFAULT_FX: FxRates = { usdGbp: 0.75, eurGbp: 0.85 };

function yahooChartUrl(symbol: string, viaProxy: boolean): string {
  // Meta price only — 1d keeps the Yahoo body small vs 5d OHLCV.
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  if (viaProxy) return `/yahoo${path}`;
  // Worker absolute path helper not used here
  return `https://query1.finance.yahoo.com${path}`;
}

export function pickMode(): "proxy" | "worker" | "direct" {
  if (import.meta.env.DEV) return "proxy";
  return "worker";
}

export class QuoteHttpError extends Error {
  readonly status: number;
  constructor(status: number, symbol: string) {
    super(`Quote HTTP ${status} for ${symbol}`);
    this.name = "QuoteHttpError";
    this.status = status;
  }
}

/** Browser-side reuse across Markets / ShareSave / Crypto within one tab. */
const CLIENT_QUOTE_TTL_MS = 90_000;
const clientQuoteMem = new Map<string, { quote: Quote; exp: number }>();
let clientFxMem: { fx: FxRates; exp: number } | null = null;

function rememberClientQuotes(
  quotes: Record<string, Quote>,
  fx: FxRates,
): void {
  const exp = Date.now() + CLIENT_QUOTE_TTL_MS;
  for (const [sym, quote] of Object.entries(quotes)) {
    clientQuoteMem.set(sym, { quote, exp });
  }
  clientFxMem = { fx, exp };
}

function readClientQuotes(symbols: string[]): {
  quotes: Record<string, Quote>;
  miss: string[];
  fx: FxRates | null;
} {
  const now = Date.now();
  const quotes: Record<string, Quote> = {};
  const miss: string[] = [];
  for (const sym of symbols) {
    const hit = clientQuoteMem.get(sym);
    if (hit && hit.exp > now) quotes[sym] = hit.quote;
    else miss.push(sym);
  }
  const fx =
    clientFxMem && clientFxMem.exp > now ? clientFxMem.fx : null;
  return { quotes, miss, fx };
}

/** Test helper — clears tab-local quote reuse. */
export function resetClientQuoteCache(): void {
  clientQuoteMem.clear();
  clientFxMem = null;
}

export async function fetchWorkerQuotes(
  symbols: string[],
): Promise<{ quotes: Record<string, Quote>; fx: FxRates } | null> {
  const unique = [...new Set(symbols.map((s) => s.trim()).filter(Boolean))].slice(
    0,
    40,
  );
  if (unique.length === 0) return null;

  const cached = readClientQuotes(unique);
  if (cached.miss.length === 0 && cached.fx) {
    return { quotes: cached.quotes, fx: cached.fx };
  }

  const base = apiBase();
  // Fetch misses (or any symbol) so FX stays fresh when the book is empty of hits.
  const fetchSyms = cached.miss.length > 0 ? cached.miss : unique;
  const res = await fetch(
    `${base}/api/prices?symbols=${encodeURIComponent(fetchSyms.join(","))}`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) {
    if (cached.miss.length === 0 && cached.fx) {
      return { quotes: cached.quotes, fx: cached.fx };
    }
    return null;
  }
  const j = (await res.json()) as {
    quotes?: Record<string, Quote>;
    fx?: FxRates;
  };
  const fx: FxRates = {
    usdGbp: j.fx?.usdGbp || cached.fx?.usdGbp || DEFAULT_FX.usdGbp,
    eurGbp: j.fx?.eurGbp || cached.fx?.eurGbp || DEFAULT_FX.eurGbp,
  };
  const fresh = j.quotes ?? {};
  rememberClientQuotes(fresh, fx);
  return {
    quotes: { ...cached.quotes, ...fresh },
    fx,
  };
}

export async function fetchChart(
  symbol: string,
  mode?: "proxy" | "worker" | "direct",
): Promise<Quote | null> {
  const resolved = mode ?? pickMode();
  let url: string;
  if (resolved === "worker") {
    const base = apiBase();
    url = `${base}/api/quote?symbol=${encodeURIComponent(symbol)}`;
  } else if (resolved === "proxy") {
    url = yahooChartUrl(symbol, true);
  } else {
    url = yahooChartUrl(symbol, false);
  }

  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new QuoteHttpError(res.status, symbol);
    }
    return null;
  }
  const data = (await res.json()) as {
    // worker shape
    price?: number;
    currency?: string;
    asOf?: string;
    symbol?: string;
    // yahoo shape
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

  if (typeof data.price === "number") {
    return {
      symbol: data.symbol ?? symbol,
      price: data.price,
      currency: data.currency ?? null,
      asOf: data.asOf ?? new Date().toISOString(),
    };
  }

  const meta = data.chart?.result?.[0]?.meta;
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

export async function buildPriceBook(
  holdings: TaggedHolding[],
  overridesFile?: HoldingOverridesFile | null,
): Promise<PriceBook> {
  const mode = pickMode();
  const omap = overridesFile
    ? overridesByKey(overridesFile)
    : new Map<string, HoldingOverride>();
  const open = holdings
    .map((h) => {
      const o = omap.get(holdingKey(h.owner, h.account, h.stock));
      return applyHoldingSizeOverride(h, o);
    })
    .filter((h) => h.heldQty > 1e-6);
  const needed = new Map<string, TickerMeta>();
  const missing: string[] = [];
  const errors: string[] = [];

  for (const h of open) {
    const o = omap.get(holdingKey(h.owner, h.account, h.stock));
    // Manual £/share or total MV — no Yahoo needed for this line
    if (
      (o?.gbpPerShare != null && o.gbpPerShare > 0) ||
      (o?.marketValueGbp != null && o.marketValueGbp > 0)
    ) {
      continue;
    }
    const meta = resolveHoldingTickerMeta(h.stock, o);
    if (!meta) {
      missing.push(h.stock);
      continue;
    }
    needed.set(meta.ticker, meta);
  }

  let fx = { ...DEFAULT_FX };
  const byTicker: Record<string, Quote> = {};
  const tickers = [...needed.keys()];

  // Worker batch already returns fx — skip a second /api/fx round-trip.
  if (mode === "worker" && tickers.length) {
    try {
      const batch = await fetchWorkerQuotes(tickers);
      if (batch) {
        fx = batch.fx;
        Object.assign(byTicker, batch.quotes);
      } else {
        errors.push("Price service unavailable");
      }
    } catch (e) {
      errors.push(`Price service: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    try {
      if (mode === "worker") {
        const base = apiBase();
        const res = await fetch(`${base}/api/fx`);
        if (res.ok) {
          const j = (await res.json()) as FxRates;
          if (j.usdGbp) fx.usdGbp = j.usdGbp;
          if (j.eurGbp) fx.eurGbp = j.eurGbp;
        }
      } else {
        const [usd, eur] = await Promise.all([
          fetchChart("USDGBP=X", mode),
          fetchChart("EURGBP=X", mode),
        ]);
        if (usd?.price) fx.usdGbp = usd.price;
        if (eur?.price) fx.eurGbp = eur.price;
      }
    } catch (e) {
      errors.push(`Exchange rates: ${e instanceof Error ? e.message : String(e)}`);
    }
    await Promise.all(
      tickers.map(async (t) => {
        try {
          const q = await fetchChart(t, mode);
          if (q) byTicker[t] = q;
          else errors.push(`No price for ${t}`);
        } catch (e) {
          errors.push(`${t}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }),
    );
  }

  const gbpPerShare: Record<string, number> = {};
  const marketValues: Record<string, number> = {};
  let latest = new Date(0).toISOString();

  for (const h of open) {
    const key = holdingKey(h.owner, h.account, h.stock);
    const o = omap.get(key);

    // Highest priority: forced market value
    if (o?.marketValueGbp != null && o.marketValueGbp > 0) {
      marketValues[key] = o.marketValueGbp;
      if (h.heldQty > 1e-9) {
        gbpPerShare[key] = o.marketValueGbp / h.heldQty;
      } else if (o.gbpPerShare != null && o.gbpPerShare > 0) {
        gbpPerShare[key] = o.gbpPerShare;
      }
      continue;
    }
    // Forced £/share
    if (o?.gbpPerShare != null && o.gbpPerShare > 0) {
      gbpPerShare[key] = o.gbpPerShare;
      marketValues[key] = o.gbpPerShare * h.heldQty;
      continue;
    }

    const meta = resolveHoldingTickerMeta(h.stock, o);
    if (!meta) continue;
    const q = byTicker[meta.ticker];
    if (!q) continue;
    if (q.asOf > latest) latest = q.asOf;
    const px = localPriceToGbp(q.price, meta, fx, q.currency);
    gbpPerShare[key] = px;
    marketValues[key] = px * h.heldQty;
  }

  return {
    asOf: latest === new Date(0).toISOString() ? new Date().toISOString() : latest,
    fx,
    byTicker,
    gbpPerShare,
    marketValues,
    missing,
    errors,
  };
}

function openSized(
  holdings: TaggedHolding[],
  omap: Map<string, HoldingOverride>,
): TaggedHolding[] {
  return holdings
    .map((h) => applyHoldingSizeOverride(h, omap.get(holdingKey(h.owner, h.account, h.stock))))
    .filter((h) => h.heldQty > 1e-6);
}

/**
 * Lay a fresh price fetch over the book's saved marks. A line the fetch
 * priced takes the new mark. An open line it did not price keeps its last
 * £/share (times today's quantity) instead of dropping to "no value", so one
 * missed or partial fetch never wipes a whole owner's values. Marks for
 * lines that are no longer open are dropped.
 */
export function mergePriceMarks(
  holdings: TaggedHolding[],
  prev: { marketValues?: Record<string, number>; gbpPerShare?: Record<string, number> },
  book: Pick<PriceBook, "marketValues" | "gbpPerShare">,
  overridesFile?: HoldingOverridesFile | null,
): { marketValues: Record<string, number>; gbpPerShare: Record<string, number> } {
  const omap = overridesFile ? overridesByKey(overridesFile) : new Map<string, HoldingOverride>();
  const marketValues: Record<string, number> = {};
  const gbpPerShare: Record<string, number> = {};
  for (const h of openSized(holdings, omap)) {
    const key = holdingKey(h.owner, h.account, h.stock);
    const fresh = book.gbpPerShare[key];
    // A typed total value stands as typed; otherwise value = £/share times
    // the quantity held now, which may have changed while the fetch ran.
    if ((omap.get(key)?.marketValueGbp ?? 0) > 0 && book.marketValues[key] != null) {
      marketValues[key] = book.marketValues[key];
      if (fresh != null) gbpPerShare[key] = fresh;
      continue;
    }
    if (fresh != null && fresh > 0) {
      gbpPerShare[key] = fresh;
      marketValues[key] = fresh * h.heldQty;
      continue;
    }
    const px = prev.gbpPerShare?.[key];
    if (px != null && px > 0) {
      gbpPerShare[key] = px;
      marketValues[key] = px * h.heldQty;
    } else if (prev.marketValues?.[key] != null) {
      marketValues[key] = prev.marketValues[key];
    }
  }
  return { marketValues, gbpPerShare };
}

/**
 * Open lines the price feed could value (a known ticker, no manual value)
 * that have no saved mark — a reason to price now rather than wait for the
 * usual 15 minutes.
 */
export function unpricedLines(
  holdings: TaggedHolding[],
  marketValues: Record<string, number> | undefined,
  overridesFile?: HoldingOverridesFile | null,
): string[] {
  const omap = overridesFile ? overridesByKey(overridesFile) : new Map<string, HoldingOverride>();
  const out: string[] = [];
  for (const h of openSized(holdings, omap)) {
    const key = holdingKey(h.owner, h.account, h.stock);
    if (marketValues?.[key] != null) continue;
    const o = omap.get(key);
    if ((o?.gbpPerShare ?? 0) > 0 || (o?.marketValueGbp ?? 0) > 0) continue;
    if (resolveHoldingTickerMeta(h.stock, o)) out.push(key);
  }
  return out;
}
