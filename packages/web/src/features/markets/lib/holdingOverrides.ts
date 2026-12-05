/**
 * Manual holding adjustments — correct ticker, qty, cost, or marks when HL
 * import / Yahoo map is wrong. Keyed by owner|account|stock (HL stock name).
 *
 * Design: every field optional; only set what you need to override.
 * Applied at display + pricing time; does not rewrite HL history.
 */

import { defineBag } from "@/features/sync/bagStore";
import type { QuoteCcy, TickerMeta } from "@investment-tracker/shared";
import {
  metaFromYahooTicker,
  lookupTicker,
} from "@investment-tracker/shared";
import {
  holdingKey,
  type OwnerTag,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";

const HOLDING_OVERRIDES_KEY = "wealth-os-holding-overrides-v1";

/**
 * Per-line manual correction. Match key is always the *imported* HL identity
 * (owner + account + stock name as stored on the holding).
 */
export type HoldingOverride = {
  /** owner|account|stock — immutable match key */
  key: string;
  owner: OwnerTag;
  account: string;
  /** Original HL stock name (match) */
  stock: string;

  // ── Identity / pricing map ──────────────────────────────────────────
  /** Display label (does not change match key) */
  displayName?: string;
  /** Yahoo symbol, e.g. NWG.L, TSLA */
  yahooTicker?: string;
  /** Quote currency for Yahoo last price */
  quoteCcy?: QuoteCcy;
  /**
   * Multiply raw Yahoo price before FX (0.01 for London pence when Yahoo
   * returns GBp). Leave blank to infer from ticker suffix.
   */
  priceScale?: number;

  // ── Position size / cost ────────────────────────────────────────────
  /** Override open quantity (shares) */
  heldQty?: number;
  /** Override total held cost basis £ */
  heldCost?: number;
  /**
   * Imported quantity when this quantity or cost was saved. A later import
   * that moves the holding makes the override stale instead of silently
   * winning. Missing on adjustments saved before this was recorded.
   */
  baselineQty?: number;
  /** Imported cost (£) when this quantity or cost was saved. */
  baselineCost?: number;

  // ── Valuation (highest priority when set) ───────────────────────────
  /** Force £ per share (skips Yahoo for this line) */
  gbpPerShare?: number;
  /** Force total market value £ (skips qty × price) */
  marketValueGbp?: number;

  notes?: string;
  updatedAt: string;
};

export type HoldingOverridesFile = {
  version: 1;
  updatedAt: string;
  overrides: HoldingOverride[];
};

export function emptyOverridesFile(): HoldingOverridesFile {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    overrides: [],
  };
}

const overridesBag = defineBag<HoldingOverridesFile>({
  key: HOLDING_OVERRIDES_KEY,
  empty: emptyOverridesFile,
  tombstones: true,
  read: (p) => {
    if (!Array.isArray(p.overrides)) return null;
    return {
      version: 1,
      updatedAt:
        typeof p.updatedAt === "string"
          ? p.updatedAt
          : new Date().toISOString(),
      overrides: (p.overrides as HoldingOverride[]).filter(
        (o) => o && typeof o.key === "string" && o.key.includes("|"),
      ),
    };
  },
  write: (file) => ({ overrides: file.overrides }),
});

export const loadHoldingOverrides = overridesBag.load;
export const saveHoldingOverrides = overridesBag.save;

export function overridesByKey(
  file: HoldingOverridesFile,
): Map<string, HoldingOverride> {
  return new Map(file.overrides.map((o) => [o.key, o]));
}

export function upsertHoldingOverride(
  file: HoldingOverridesFile,
  override: HoldingOverride,
): HoldingOverridesFile {
  const rest = file.overrides.filter((o) => o.key !== override.key);
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    overrides: [...rest, { ...override, updatedAt: new Date().toISOString() }],
  };
}

export function removeHoldingOverride(
  file: HoldingOverridesFile,
  key: string,
): HoldingOverridesFile {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    overrides: file.overrides.filter((o) => o.key !== key),
  };
}

/** Resolve ticker meta: override → TICKER_MAP → free-typed Yahoo heuristics. */
export function resolveHoldingTickerMeta(
  stockName: string,
  override?: HoldingOverride | null,
): TickerMeta | null {
  if (override?.yahooTicker?.trim()) {
    const t = override.yahooTicker.trim().toUpperCase();
    const base = metaFromYahooTicker(t);
    if (!base) return null;
    return {
      ticker: t,
      ccy: override.quoteCcy ?? base.ccy,
      scale:
        override.priceScale != null && override.priceScale > 0
          ? override.priceScale
          : base.scale,
    };
  }
  const mapped = lookupTicker(stockName);
  if (mapped && (override?.quoteCcy || override?.priceScale != null)) {
    return {
      ...mapped,
      ccy: override.quoteCcy ?? mapped.ccy,
      scale:
        override.priceScale != null && override.priceScale > 0
          ? override.priceScale
          : mapped.scale,
    };
  }
  return mapped;
}

const QTY_EPS = 1e-4;
const COST_EPS = 0.02;

/**
 * Whether a saved quantity or cost may replace the imported figures.
 * A closed holding is never reopened. An adjustment that remembers the
 * quantity it was based on steps aside when a later import changes it.
 * Older adjustments, which have no baseline, still apply while the line is open.
 */
export function adjustmentSizeState(
  engine: { heldQty: number; heldCost: number } | null | undefined,
  override?: HoldingOverride | null,
): "none" | "applied" | "review" {
  if (!override) return "none";
  if (override.heldQty == null && override.heldCost == null) return "none";
  const qty = engine?.heldQty ?? 0;
  if (!(qty > 1e-6)) return "review";
  const hasBaseline = override.baselineQty != null || override.baselineCost != null;
  if (!hasBaseline) return "applied";
  const qtyDrift =
    override.baselineQty != null && Math.abs(qty - override.baselineQty) > QTY_EPS;
  const costDrift =
    override.baselineCost != null &&
    Math.abs((engine?.heldCost ?? 0) - override.baselineCost) > COST_EPS;
  return qtyDrift || costDrift ? "review" : "applied";
}

/** Remember the imported quantity and cost underneath a size adjustment. */
export function stampSizeBaseline(
  override: HoldingOverride,
  engine?: { heldQty: number; heldCost: number } | null,
): HoldingOverride {
  if (override.heldQty == null && override.heldCost == null) {
    const { baselineQty: _qty, baselineCost: _cost, ...rest } = override;
    return rest;
  }
  return {
    ...override,
    baselineQty: engine?.heldQty ?? 0,
    baselineCost: engine?.heldCost ?? 0,
  };
}

type SizeAdjustmentReview = {
  key: string;
  stock: string;
  owner: string;
  account: string;
  message: string;
};

/** Adjustments whose quantity or cost must not be applied after an import. */
export function sizeAdjustmentReviews(
  holdings: Array<{
    owner: string;
    account: string;
    stock: string;
    heldQty: number;
    heldCost: number;
  }>,
  file: HoldingOverridesFile,
): SizeAdjustmentReview[] {
  const byKey = new Map(
    holdings.map((h) => [holdingKey(h.owner, h.account, h.stock), h] as const),
  );
  const out: SizeAdjustmentReview[] = [];
  for (const o of file.overrides) {
    const engine = byKey.get(o.key);
    if (adjustmentSizeState(engine, o) !== "review") continue;
    const closed = !((engine?.heldQty ?? 0) > 1e-6);
    const qty =
      o.heldQty != null ? `${o.heldQty} shares` : "a saved cost";
    const message = closed
      ? `${o.stock} (${o.owner} · ${o.account}): the saved adjustment (${qty}) is not being used, because the imported holding is now closed. Clear it, or set a new one if you still need a correction.`
      : `${o.stock} (${o.owner} · ${o.account}): the saved adjustment (${qty}) no longer matches the imported holding, so it is not being used. Review or clear it.`;
    out.push({
      key: o.key,
      stock: o.stock,
      owner: o.owner,
      account: o.account,
      message,
    });
  }
  return out;
}

/** Apply qty/cost overrides for valuation inputs. */
export function applyHoldingSizeOverride(
  h: TaggedHolding,
  override?: HoldingOverride | null,
): TaggedHolding {
  if (adjustmentSizeState(h, override) !== "applied" || !override) return h;
  return {
    ...h,
    heldQty: override.heldQty != null ? override.heldQty : h.heldQty,
    heldCost: override.heldCost != null ? override.heldCost : h.heldCost,
  };
}

export function displayStockName(
  stock: string,
  override?: HoldingOverride | null,
): string {
  return override?.displayName?.trim() || stock;
}

/** Blank form template for a holding line. */
export function draftOverrideFromHolding(h: TaggedHolding): HoldingOverride {
  const meta = lookupTicker(h.stock);
  return {
    key: holdingKey(h.owner, h.account, h.stock),
    owner: h.owner,
    account: String(h.account),
    stock: h.stock,
    displayName: undefined,
    yahooTicker: meta?.ticker,
    quoteCcy: meta?.ccy,
    priceScale: meta?.scale,
    heldQty: undefined,
    heldCost: undefined,
    gbpPerShare: undefined,
    marketValueGbp: undefined,
    notes: undefined,
    updatedAt: new Date().toISOString(),
  };
}
