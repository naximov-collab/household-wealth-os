/**
 * Live equity-scheme share marks via Yahoo (same path as markets prices).
 * Grant.ticker is a Yahoo symbol (e.g. NWG.L). Marks stored as £ per share.
 */

import {
  applyEquityShareMarks,
  type EquityGrant,
} from "@investment-tracker/core";
import {
  localPriceToGbp,
  metaFromYahooTicker,
  type FxRates,
} from "@investment-tracker/shared";
import { fetchChart, fetchWorkerQuotes, pickMode } from "@/features/markets/lib/prices";

const DEFAULT_FX: FxRates = { usdGbp: 0.75, eurGbp: 0.85 };

export type EquityPriceResult = {
  ok: boolean;
  priced: number;
  total: number;
  byTicker: Record<string, number>;
  asOf: string;
  errors: string[];
  missing: string[];
  title: string;
  detail: string;
  grants: EquityGrant[];
};

async function fetchFx(mode: ReturnType<typeof pickMode>): Promise<FxRates> {
  const fx = { ...DEFAULT_FX };
  try {
    if (mode === "worker") {
      const batch = await fetchWorkerQuotes(["USDGBP=X", "EURGBP=X"]);
      if (batch?.fx.usdGbp) fx.usdGbp = batch.fx.usdGbp;
      if (batch?.fx.eurGbp) fx.eurGbp = batch.fx.eurGbp;
      return fx;
    }
    const [usd, eur] = await Promise.all([
      fetchChart("USDGBP=X", mode),
      fetchChart("EURGBP=X", mode),
    ]);
    if (usd?.price) fx.usdGbp = usd.price;
    if (eur?.price) fx.eurGbp = eur.price;
  } catch {
    /* defaults */
  }
  return fx;
}

/** Unique Yahoo tickers from grants (uppercase). */
function equityTickersFromGrants(grants: EquityGrant[]): string[] {
  return [
    ...new Set(
      grants
        .map((g) => g.ticker?.trim().toUpperCase())
        .filter((t): t is string => Boolean(t)),
    ),
  ];
}

/**
 * Fetch £/share for free-typed Yahoo tickers.
 */
async function fetchEquityGbpByTicker(
  tickers: string[],
): Promise<{
  byTicker: Record<string, number>;
  asOf: string;
  errors: string[];
  missing: string[];
}> {
  const mode = pickMode();
  const unique = [
    ...new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean)),
  ];
  const byTicker: Record<string, number> = {};
  const errors: string[] = [];
  const missing: string[] = [];
  let asOf = new Date().toISOString();

  if (unique.length === 0) {
    return { byTicker, asOf, errors, missing };
  }

  const applyOne = (
    sym: string,
    q: { price: number; currency?: string | null; asOf?: string },
    fx: FxRates,
  ) => {
    const meta = metaFromYahooTicker(sym);
    if (!meta) {
      missing.push(sym);
      return;
    }
    if (q.asOf) asOf = q.asOf;
    const gbp = localPriceToGbp(q.price, meta, fx, q.currency);
    if (gbp > 0 && Number.isFinite(gbp)) {
      byTicker[sym] = gbp;
    } else {
      missing.push(sym);
    }
  };

  if (mode === "worker") {
    try {
      const batch = await fetchWorkerQuotes(unique);
      const fx = batch?.fx ?? (await fetchFx(mode));
      for (const sym of unique) {
        if (!metaFromYahooTicker(sym)) {
          missing.push(sym);
          continue;
        }
        const q = batch?.quotes[sym];
        if (!q || !(q.price > 0)) {
          missing.push(sym);
          continue;
        }
        applyOne(sym, q, fx);
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
      for (const sym of unique) missing.push(sym);
    }
  } else {
    const fx = await fetchFx(mode);
    await Promise.all(
      unique.map(async (sym) => {
        const meta = metaFromYahooTicker(sym);
        if (!meta) {
          missing.push(sym);
          return;
        }
        try {
          const q = await fetchChart(meta.ticker, mode);
          if (!q || !(q.price > 0)) {
            missing.push(sym);
            return;
          }
          applyOne(sym, q, fx);
        } catch (e) {
          errors.push(`${sym}: ${e instanceof Error ? e.message : String(e)}`);
          missing.push(sym);
        }
      }),
    );
  }

  return { byTicker, asOf, errors, missing };
}

/** Refresh shareMark on grants that have a ticker. */
export async function refreshEquityGrantPrices(
  grants: EquityGrant[],
): Promise<EquityPriceResult> {
  const tickers = equityTickersFromGrants(grants);
  const total = tickers.length;
  if (total === 0) {
    return {
      ok: true,
      priced: 0,
      total: 0,
      byTicker: {},
      asOf: new Date().toISOString(),
      errors: [],
      missing: [],
      title: "No tickers",
      detail: "Add a Yahoo ticker (e.g. NWG.L) on a grant to live-price it.",
      grants,
    };
  }

  const { byTicker, asOf, errors, missing } =
    await fetchEquityGbpByTicker(tickers);
  const priced = Object.keys(byTicker).length;
  const next = applyEquityShareMarks(grants, byTicker, asOf);
  const changed = next.some(
    (g, i) =>
      g.shareMark !== grants[i].shareMark || g.markAsOf !== grants[i].markAsOf,
  );

  return {
    ok: priced > 0 && errors.length === 0,
    priced,
    total,
    byTicker,
    asOf,
    errors,
    missing,
    title:
      priced > 0
        ? `Updated ${priced} ticker${priced === 1 ? "" : "s"}`
        : "No prices",
    detail:
      priced > 0
        ? `Marks refreshed · ${asOf.slice(0, 16).replace("T", " ")} UTC${
            missing.length ? ` · missing: ${missing.join(", ")}` : ""
          }`
        : missing.length
          ? `Could not quote: ${missing.join(", ")}`
          : "No quotes returned",
    grants: changed ? next : grants,
  };
}
