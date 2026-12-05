/**
 * Check a typed price ticker before it is saved. HL shows its own short codes
 * (OCDO, WKL); the price source needs the exchange ending (OCDO.L, WKL.AS).
 * When the typed code has no price, offer the listings Yahoo search returns.
 */

import { fetchChart } from "@/features/markets/lib/prices";
import { searchSymbols, type SearchHit } from "@/features/markets/lib/serverSymbols";

export type TickerCheck =
  | { state: "ok"; price: number; currency: string | null }
  | { state: "missing"; suggestions: SearchHit[] };

/** Secondary venues and fund codes that never carry an HL holding's price. */
const NOISE = /^0P|\.(XC|XD|BO|NS)$/;

/** Plain name from an HL line: "Ocado Group plc Ordinary 2p" → "Ocado Group". */
export function searchNameFromStock(stock: string): string {
  const cut = stock
    .replace(/\s+(plc|ltd|limited|inc\.?|corp\.?|n\.?v\.?|s\.?a\.?|ag|se|cva|ord(inary)?|class|com(mon)?|shs?|ads?|adr)\b.*$/i, "")
    .replace(/[^A-Za-z0-9&' .-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cut || stock).slice(0, 40);
}

/**
 * Listings worth offering, best first: the typed code on its home exchange
 * (OCDO → OCDO.L), then the rest in Yahoo's order. At most `max`.
 */
export function rankTickerSuggestions(hits: SearchHit[], typed: string, max = 3): SearchHit[] {
  const t = typed.trim().toUpperCase();
  const seen = new Set<string>();
  const kept: SearchHit[] = [];
  for (const h of hits) {
    const s = h.symbol.toUpperCase();
    if (s === t || seen.has(s) || NOISE.test(s)) continue;
    seen.add(s);
    kept.push(h);
  }
  const home = (h: SearchHit) => (t && h.symbol.toUpperCase().startsWith(`${t}.`) ? 0 : 1);
  return kept
    .map((h, i) => ({ h, i }))
    .sort((a, b) => home(a.h) - home(b.h) || a.i - b.i)
    .slice(0, max)
    .map(({ h }) => h);
}

/** Price for the typed ticker, or suggestions from its code and the holding's name. */
export async function checkTicker(typed: string, stock: string): Promise<TickerCheck | null> {
  const t = typed.trim().toUpperCase();
  if (!t) return null;
  try {
    const quote = await fetchChart(t);
    if (quote && Number.isFinite(quote.price) && quote.price > 0) {
      return { state: "ok", price: quote.price, currency: quote.currency };
    }
  } catch {
    /* fall through to suggestions */
  }
  let hits: SearchHit[] = [];
  try {
    hits = await searchSymbols(t);
    if (rankTickerSuggestions(hits, t).length === 0) {
      hits = await searchSymbols(searchNameFromStock(stock));
    }
  } catch {
    hits = [];
  }
  return { state: "missing", suggestions: rankTickerSuggestions(hits, t) };
}
