/**
 * Live crypto marks via Yahoo (GBP pairs preferred, USD + FX fallback).
 * Reuses the same proxy/worker path as equities.
 */

import type { CryptoPosition } from "@investment-tracker/core";
import {
  fetchChart,
  fetchWorkerQuotes,
  pickMode,
  QuoteHttpError,
} from "@/features/markets/lib/prices";

/** Common asset → Yahoo symbol. Unknown tickers try `${ASSET}-GBP` then `${ASSET}-USD`. */
const KNOWN_YAHOO: Record<string, { gbp?: string; usd?: string }> = {
  BTC: { gbp: "BTC-GBP", usd: "BTC-USD" },
  XBT: { gbp: "BTC-GBP", usd: "BTC-USD" },
  ETH: { gbp: "ETH-GBP", usd: "ETH-USD" },
  SOL: { gbp: "SOL-GBP", usd: "SOL-USD" },
  XRP: { gbp: "XRP-GBP", usd: "XRP-USD" },
  ADA: { gbp: "ADA-GBP", usd: "ADA-USD" },
  DOGE: { gbp: "DOGE-GBP", usd: "DOGE-USD" },
  DOT: { gbp: "DOT-GBP", usd: "DOT-USD" },
  AVAX: { gbp: "AVAX-GBP", usd: "AVAX-USD" },
  LINK: { gbp: "LINK-GBP", usd: "LINK-USD" },
  MATIC: { gbp: "MATIC-GBP", usd: "MATIC-USD" },
  POL: { gbp: "POL-GBP", usd: "POL-USD" },
  LTC: { gbp: "LTC-GBP", usd: "LTC-USD" },
  BCH: { gbp: "BCH-GBP", usd: "BCH-USD" },
  BNB: { gbp: "BNB-GBP", usd: "BNB-USD" },
  ATOM: { gbp: "ATOM-GBP", usd: "ATOM-USD" },
  UNI: { gbp: "UNI-GBP", usd: "UNI-USD" },
  AAVE: { gbp: "AAVE-GBP", usd: "AAVE-USD" },
  SHIB: { usd: "SHIB-USD" },
  PEPE: { usd: "PEPE-USD" },
};

export type CryptoPriceResult = {
  ok: boolean;
  priced: number;
  total: number;
  byAsset: Record<string, number>;
  asOf: string;
  errors: string[];
  missing: string[];
  title: string;
  detail: string;
  positions: CryptoPosition[];
};

export function normalizeAsset(asset: string): string {
  return asset.trim().toUpperCase().replace(/^X-/, "");
}

/**
 * The one Yahoo symbol a coin is charted and scanned under (BTC → BTC-GBP).
 * Deterministic so the household list on the server, the nightly weekly scan
 * and the holding page all name the same series: the known GBP pair, else the
 * known USD pair, else `${ASSET}-USD` (Yahoo lists far more USD pairs).
 */
export function cryptoChartSymbol(asset: string): string {
  const a = normalizeAsset(asset);
  const known = KNOWN_YAHOO[a];
  return known?.gbp ?? known?.usd ?? `${a}-USD`;
}

/** Yahoo symbols to try for an asset, GBP pair first so no FX step is needed. */
export function yahooCandidates(asset: string): string[] {
  const a = normalizeAsset(asset);
  const known = KNOWN_YAHOO[a];
  const out: string[] = [];
  if (known?.gbp) out.push(known.gbp);
  if (known?.usd) out.push(known.usd);
  // Generic attempts
  out.push(`${a}-GBP`, `${a}-USD`);
  return [...new Set(out)];
}

async function fetchUsdGbp(): Promise<number> {
  const mode = pickMode();
  try {
    if (mode === "worker") {
      const batch = await fetchWorkerQuotes(["USDGBP=X"]);
      if (batch?.fx.usdGbp && batch.fx.usdGbp > 0) return batch.fx.usdGbp;
    }
    const q = await fetchChart("USDGBP=X", mode);
    if (q?.price && q.price > 0) return q.price;
  } catch {
    /* fall through */
  }
  return 0.75;
}

/**
 * Fetch GBP unit prices for a set of crypto asset tickers (e.g. BTC, ETH).
 */
async function fetchCryptoGbpByAsset(
  assets: string[],
): Promise<{
  byAsset: Record<string, number>;
  asOf: string;
  errors: string[];
  missing: string[];
}> {
  const mode = pickMode();
  const unique = [...new Set(assets.map(normalizeAsset).filter(Boolean))];
  const byAsset: Record<string, number> = {};
  const errors: string[] = [];
  const missing: string[] = [];
  let asOf = new Date().toISOString();
  let usdGbp: number | null = null;

  const applyQuote = async (
    asset: string,
    sym: string,
    q: { price: number; currency?: string | null; asOf?: string },
  ) => {
    let gbpPx = q.price;
    const isUsd =
      sym.endsWith("-USD") || (q.currency ?? "").toUpperCase() === "USD";
    if (isUsd) {
      if (usdGbp == null) usdGbp = await fetchUsdGbp();
      gbpPx = q.price * usdGbp;
    }
    byAsset[asset] = gbpPx;
    if (q.asOf) asOf = q.asOf;
  };

  if (mode === "worker") {
    const candidatesByAsset = unique.map((asset) => ({
      asset,
      candidates: yahooCandidates(asset),
    }));
    const allSyms = [
      ...new Set(candidatesByAsset.flatMap((r) => r.candidates.slice(0, 2))),
    ];
    try {
      const batch = await fetchWorkerQuotes(allSyms);
      if (batch?.fx.usdGbp) usdGbp = batch.fx.usdGbp;
      for (const { asset, candidates } of candidatesByAsset) {
        const hit = candidates.find((sym) => {
          const q = batch?.quotes[sym];
          return q != null && q.price > 0;
        });
        if (!hit || !batch?.quotes[hit]) {
          missing.push(asset);
          continue;
        }
        await applyQuote(asset, hit, batch.quotes[hit]!);
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
      for (const asset of unique) missing.push(asset);
    }
  } else {
    await Promise.all(
      unique.map(async (asset) => {
        const candidates = yahooCandidates(asset);
        let blocked = false;
        for (const sym of candidates) {
          try {
            const q = await fetchChart(sym, mode);
            if (!q || !(q.price > 0)) continue;
            await applyQuote(asset, sym, q);
            return;
          } catch (e) {
            if (
              e instanceof QuoteHttpError &&
              (e.status === 401 || e.status === 403)
            ) {
              blocked = true;
            }
            errors.push(
              `${asset}/${sym}: ${e instanceof Error ? e.message : String(e)}`,
            );
          }
        }
        if (!blocked) missing.push(asset);
      }),
    );
  }

  return { byAsset, asOf, errors, missing };
}

/** Live marks older than this refresh themselves when the Crypto page opens. */
const MARK_STALE_DAYS = 7;

/**
 * True when every held coin's mark is at least a week old (or missing). "Every"
 * rather than "some": a coin Yahoo cannot price keeps its manual date forever
 * and must not trigger a refresh — and a sync push — on every visit.
 */
export function marksNeedWeeklyRefresh(
  positions: CryptoPosition[],
  today = new Date(),
): boolean {
  const held = positions.filter((p) => p.quantity > 0);
  if (held.length === 0) return false;
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - MARK_STALE_DAYS);
  const cutoffIso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
  return held.every((p) => !p.markAsOf || p.markAsOf <= cutoffIso);
}

/** Apply live GBP unit prices onto positions (clears total-value override). */
export function applyCryptoPrices(
  positions: CryptoPosition[],
  byAsset: Record<string, number>,
  asOf: string,
): CryptoPosition[] {
  const day = asOf.slice(0, 10);
  return positions.map((p) => {
    const key = normalizeAsset(p.asset);
    const px = byAsset[key];
    if (px == null || !(px > 0)) return p;
    return {
      ...p,
      priceGbp: Math.round(px * 1e8) / 1e8,
      marketValueGbp: undefined,
      markAsOf: day,
    };
  });
}

export async function refreshCryptoPositionPrices(
  positions: CryptoPosition[],
): Promise<CryptoPriceResult> {
  const total = positions.filter((p) => p.quantity > 0).length;
  if (total === 0) {
    return {
      ok: true,
      priced: 0,
      total: 0,
      byAsset: {},
      asOf: new Date().toISOString(),
      errors: [],
      missing: [],
      title: "No crypto to price",
      detail: "Add a position with quantity first.",
      positions,
    };
  }

  const assets = positions.map((p) => p.asset);
  const { byAsset, asOf, errors, missing } =
    await fetchCryptoGbpByAsset(assets);
  const next = applyCryptoPrices(positions, byAsset, asOf);

  let priced = 0;
  for (const p of next) {
    const key = normalizeAsset(p.asset);
    if (byAsset[key] != null && p.quantity > 0) priced++;
  }

  const hardFail = priced === 0;
  const partial = priced > 0 && (missing.length > 0 || errors.length > 0);

  let title: string;
  let detail: string;
  if (hardFail) {
    title = "Crypto price refresh failed";
    const authFail = errors.some((e) => /HTTP 401|HTTP 403/.test(e));
    detail = authFail
      ? "Could not reach live prices (session blocked). Refresh the page, sign in again, then retry."
      : missing.length > 0
        ? `No live mark for: ${missing.join(", ")}. Try a common ticker (BTC, ETH) or set price manually.`
        : errors.slice(0, 2).join(" · ") || "Could not fetch crypto quotes.";
  } else if (partial) {
    title = "Crypto prices updated (with notes)";
    detail = `Priced ${priced} of ${total}. ${
      missing.length ? `Missing: ${missing.join(", ")}.` : ""
    } ${errors.slice(0, 1).join(" ")}`.trim();
  } else {
    title = "Crypto prices updated";
    detail = `Live GBP marks applied to ${priced} position${priced === 1 ? "" : "s"}.`;
  }

  return {
    ok: !hardFail,
    priced,
    total,
    byAsset,
    asOf,
    errors,
    missing,
    title,
    detail,
    positions: next,
  };
}
