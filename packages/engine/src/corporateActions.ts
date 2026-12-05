/** Versioned corporate-action rules applied during event build. */

interface StockSplitRule {
  date: string;
  stock: string;
  factor: number;
  note: string;
  /**
   * Cash is paid for the fraction, so the holding keeps whole shares only
   * (65 × 8/9 → 57, not 57.78). Exact multiples stay whole.
   */
  floorFraction?: boolean;
}

interface RightsIssueRule {
  date: string;
  stock: string;
  newShares: number;
  cashPaidGbp: number;
  /** Account that paid / received shares */
  account: string;
  note: string;
}

interface TakeoverRule {
  date: string;
  stock: string;
  cashGbp: number;
  account: string;
  note: string;
}

interface SpinoffRule {
  date: string;
  parent: string;
  child: string;
  /** Parent shares per 1 child share */
  ratioParentToChild: number;
  parentPriceGbp: number;
  childPriceGbp: number;
  note: string;
  /** Entitlement is whole child shares only (the broker rounds down). */
  wholeShares?: boolean;
}

interface CashCloseRule {
  date: string;
  stock: string;
  cashGbp: number;
  account: string;
  note: string;
}

interface DistRule {
  date: string;
  stock: string;
  cashGbp: number;
  account: string;
  note: string;
}

interface IpoAllotmentRule {
  stock: string;
  /** IPO price per share in £ as HL charged it (FX included). */
  priceGbp: number;
}

/**
 * IPO allocations HL books as a cash debit with no share count, by reference.
 * SpaceX (12 Jun 2026): £1,207.83 / 12, £11,977.63 / 119 and £6,039.00 / 60
 * all come to £100.65 a share, matching the counts HL shows.
 */
export const IPO_ALLOTMENTS: Record<string, IpoAllotmentRule> = {
  NSPCXIPOIP: { stock: "SpaceX", priceGbp: 100.65 },
};

/** Whole shares bought by an IPO debit, or null when it is not within 0.5% of a whole number. */
export function ipoAllotmentQty(valueGbp: number, priceGbp: number): number | null {
  const paid = Math.abs(valueGbp);
  if (!(paid > 0) || !(priceGbp > 0)) return null;
  const raw = paid / priceGbp;
  const qty = Math.round(raw);
  if (qty < 1) return null;
  return Math.abs(raw - qty) / qty <= 0.005 ? qty : null;
}

/**
 * Quantity after a split. `floorFraction` drops the fractional share (cash in
 * lieu is a separate distribution) and snaps values that are already whole
 * off floating-point dust, so 9 × 8/9 stays 8 and 65 × 8/9 becomes 57.
 */
export function applySplitQuantity(
  qty: number,
  factor: number,
  floorFraction: boolean,
): number {
  if (!(qty > 0) || !(factor > 0) || !Number.isFinite(qty) || !Number.isFinite(factor)) {
    return 0;
  }
  const raw = qty * factor;
  if (!floorFraction) return raw;
  const nearest = Math.round(raw);
  if (Math.abs(raw - nearest) <= 1e-6 * Math.max(1, Math.abs(nearest))) return nearest;
  return Math.floor(raw + 1e-8);
}

export const STOCK_SPLITS: StockSplitRule[] = [
  { date: "2020-08-31", stock: "Tesla Inc", factor: 5, note: "5-for-1 stock split" },
  { date: "2022-08-25", stock: "Tesla Inc", factor: 3, note: "3-for-1 stock split" },
  { date: "2021-07-20", stock: "NVIDIA Corp", factor: 4, note: "4-for-1 stock split" },
  {
    date: "2024-10-01",
    stock: "Super Micro Computer Inc",
    factor: 10,
    note: "10-for-1 stock split",
  },
  {
    date: "2024-09-10",
    stock: "Sirius XM Holdings Inc",
    factor: 0.1,
    note: "1-for-10 reverse stock split",
  },
  {
    // Effective 9 Dec 2025 (RNS 7230K, 8 Dec 2025). 8 new shares for every
    // 9 old. The fraction is cashed; HL booked the SIPP credit on 24 Dec.
    date: "2025-12-09",
    stock: "Unilever plc",
    factor: 8 / 9,
    floorFraction: true,
    note: "8-for-9 share consolidation after the ice-cream demerger (whole shares)",
  },
];

export const RIGHTS_ISSUES: RightsIssueRule[] = [
  {
    date: "2021-09-23",
    stock: "easyJet plc",
    newShares: 132,
    cashPaidGbp: 541.2,
    account: "ISA",
    note: "31-for-47 rights issue @ 410p; subscription payment SUB DR",
  },
];

export const TAKEOVERS: TakeoverRule[] = [
  {
    date: "2023-10-17",
    stock: "Activision Blizzard Inc",
    cashGbp: 1546.9,
    account: "ISA",
    note: "Microsoft takeover – net cash payment (TKO CR)",
  },
];

export const SPINOFFS: SpinoffRule[] = [
  {
    date: "2025-10-20",
    parent: "Thyssenkrupp AG",
    child: "TKMS GmbH",
    ratioParentToChild: 20,
    parentPriceGbp: 8.5,
    childPriceGbp: 52,
    note: "1 TKMS for every 20 Thyssenkrupp shares (49% spin-off)",
  },
  {
    // Completed 6 Dec 2025 (RNS 6092K): 1 TMICC share for every 5 Unilever
    // shares, rounded down to a whole number. UK base cost (TCGA 1992 s.130
    // / s.272) uses the 8 Dec 2025 LSE closing mid-prices — Unilever 4,159.50p
    // and TMICC 1,123.70p — which Unilever publishes as about 94.87% / 5.13%
    // when the holding divides by five. Prices are in pounds per share.
    date: "2025-12-06",
    parent: "Unilever plc",
    child: "The Magnum Ice Cream Company",
    ratioParentToChild: 5,
    parentPriceGbp: 41.595,
    childPriceGbp: 11.237,
    wholeShares: true,
    note: "1 Magnum share for every 5 Unilever shares (demerger, whole shares; UK base cost from 8 Dec 2025 LSE mids)",
  },
];

export const WRITEOFFS: CashCloseRule[] = [
  {
    date: "2024-10-25",
    stock: "VG Acquisition Corp",
    cashGbp: 1.43,
    account: "ISA",
    note: "Chrome Holding Co net fraction (FRC CR) – residual after 23andMe collapse",
  },
];

export const CAPITAL_DISTRIBUTIONS: DistRule[] = [
  {
    date: "2025-12-24",
    stock: "Unilever plc",
    cashGbp: 37.66,
    account: "SIPP",
    note: "Cash for the fraction after the 8-for-9 consolidation (net FRC CR)",
  },
];
