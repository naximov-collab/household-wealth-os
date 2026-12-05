/** Canonical stock name → Yahoo/Excel ticker + quote currency */

export type QuoteCcy = "USD" | "EUR" | "GBp" | "GBP";

export interface TickerMeta {
  ticker: string;
  ccy: QuoteCcy;
  /** Multiply local price to major unit before FX (0.01 for London pence) */
  scale: number;
}

export const TICKER_MAP: Record<string, TickerMeta> = {
  "Tesla Inc": { ticker: "TSLA", ccy: "USD", scale: 1 },
  "Adobe Inc": { ticker: "ADBE", ccy: "USD", scale: 1 },
  "Baidu Inc": { ticker: "BIDU", ccy: "USD", scale: 1 },
  "Bumble Inc": { ticker: "BMBL", ccy: "USD", scale: 1 },
  "Coinbase Global Inc": { ticker: "COIN", ccy: "USD", scale: 1 },
  "Harbour Energy plc": { ticker: "HBR.L", ccy: "GBp", scale: 0.01 },
  "Quantum Computing Inc": { ticker: "QUBT", ccy: "USD", scale: 1 },
  "Scottish Mortgage Investment Trust": { ticker: "SMT.L", ccy: "GBp", scale: 0.01 },
  SpaceX: { ticker: "SPCX", ccy: "USD", scale: 1 },
  "Strategy Inc (MicroStrategy)": { ticker: "MSTR", ccy: "USD", scale: 1 },
  "Take-Two Interactive": { ticker: "TTWO", ccy: "USD", scale: 1 },
  "ASML Holding NV": { ticker: "ASML", ccy: "USD", scale: 1 },
  "Edinburgh Worldwide Investment Trust": { ticker: "EWI.L", ccy: "GBp", scale: 0.01 },
  "Super Micro Computer Inc": { ticker: "SMCI", ccy: "USD", scale: 1 },
  "Ubiquiti Inc": { ticker: "UI", ccy: "USD", scale: 1 },
  "Unilever plc": { ticker: "ULVR.L", ccy: "GBp", scale: 0.01 },
  "The Magnum Ice Cream Company": { ticker: "MICC.L", ccy: "GBp", scale: 0.01 },
  "NVIDIA Corp": { ticker: "NVDA", ccy: "USD", scale: 1 },
  "Palantir Technologies Inc": { ticker: "PLTR", ccy: "USD", scale: 1 },
  "Advanced Micro Devices Inc": { ticker: "AMD", ccy: "USD", scale: 1 },
  "Intel Corporation": { ticker: "INTC", ccy: "USD", scale: 1 },
  "Cisco Systems Inc": { ticker: "CSCO", ccy: "USD", scale: 1 },
  "Apple Inc": { ticker: "AAPL", ccy: "USD", scale: 1 },
  "Nike Inc": { ticker: "NKE", ccy: "USD", scale: 1 },
  "Airbnb Inc": { ticker: "ABNB", ccy: "USD", scale: 1 },
  "Sirius XM Holdings Inc": { ticker: "SIRI", ccy: "USD", scale: 1 },
  "easyJet plc": { ticker: "EZJ.L", ccy: "GBp", scale: 0.01 },
  "Opera Ltd": { ticker: "OPRA", ccy: "USD", scale: 1 },
  "Mercadolibre Inc": { ticker: "MELI", ccy: "USD", scale: 1 },
  "Logitech International SA": { ticker: "LOGI", ccy: "USD", scale: 1 },
  "Texas Instruments": { ticker: "TXN", ccy: "USD", scale: 1 },
  "Salesforce.com Inc": { ticker: "CRM", ccy: "USD", scale: 1 },
  "Thyssenkrupp AG": { ticker: "TKA.DE", ccy: "EUR", scale: 1 },
  "TKMS GmbH": { ticker: "TKMS.DE", ccy: "EUR", scale: 1 },
  "NatWest Group plc": { ticker: "NWG.L", ccy: "GBp", scale: 0.01 },
  NatWest: { ticker: "NWG.L", ccy: "GBp", scale: 0.01 },
};

/** Resolve Yahoo meta from a free-typed ticker (NWG.L, TSLA, …). */
export function metaFromYahooTicker(raw: string): TickerMeta | null {
  const ticker = raw.trim().toUpperCase();
  if (!ticker) return null;
  for (const m of Object.values(TICKER_MAP)) {
    if (m.ticker.toUpperCase() === ticker) return { ...m, ticker: m.ticker };
  }
  if (ticker.endsWith(".L")) return { ticker, ccy: "GBp", scale: 0.01 };
  if (
    ticker.endsWith(".DE") ||
    ticker.endsWith(".PA") ||
    ticker.endsWith(".AS") ||
    ticker.endsWith(".MI") ||
    ticker.endsWith(".MC")
  ) {
    return { ticker, ccy: "EUR", scale: 1 };
  }
  // Bare UK-style 3–4 letter + unlikely; default US major unit
  return { ticker, ccy: "USD", scale: 1 };
}

export interface FxRates {
  /** GBP per 1 USD */
  usdGbp: number;
  /** GBP per 1 EUR */
  eurGbp: number;
}

/** Normalise a feed currency code ("GBp", "GBX", "gbp", …) to QuoteCcy, or null if unknown. */
function quoteCcyFromFeed(code: string | null | undefined): QuoteCcy | null {
  if (!code) return null;
  const c = code.trim();
  if (c === "GBp" || c.toUpperCase() === "GBX") return "GBp";
  const upper = c.toUpperCase();
  if (upper === "GBP") return "GBP";
  if (upper === "USD") return "USD";
  if (upper === "EUR") return "EUR";
  return null;
}

/**
 * Convert a local-market last price into £ per share.
 * When the feed reports the quote currency (Yahoo `currency`: GBp = pence, GBP = pounds),
 * that decides pence vs pounds. Without it, GBp meta assumes pence unless the quote looks
 * like pounds (&lt;100 for .L names) — a legacy guess that misprices sub-£1 shares.
 */
export function localPriceToGbp(
  localPrice: number,
  meta: TickerMeta,
  fx: FxRates,
  quoteCcy?: string | null,
): number {
  let local = localPrice;
  let ccy = meta.ccy;
  let scale = meta.scale;
  const feedCcy = quoteCcyFromFeed(quoteCcy);
  if (feedCcy) {
    ccy = feedCcy;
    scale = feedCcy === "GBp" ? 0.01 : 1;
  } else if (ccy === "GBp" && scale < 1 && local < 100) {
    scale = 1; // already in pounds
  }
  const major = local * scale;
  if (ccy === "USD") return major * fx.usdGbp;
  if (ccy === "EUR") return major * fx.eurGbp;
  return major; // GBp/GBP after scale
}

export function lookupTicker(stock: string): TickerMeta | null {
  return TICKER_MAP[stock] ?? null;
}
