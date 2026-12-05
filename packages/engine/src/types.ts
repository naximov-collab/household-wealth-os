/** ISO date string YYYY-MM-DD */
export type IsoDate = string;

export type AccountId = "ISA" | "SIPP" | string;

export type EventKind =
  | "BUY"
  | "SELL"
  | "SPLIT"
  | "RIGHTS"
  | "TAKEOVER"
  | "SPINOFF"
  | "WRITEOFF"
  | "DIST"
  | "IPO_FEE";

export interface RawTransaction {
  account: AccountId;
  tradeDate: IsoDate | null;
  settleDate: IsoDate | null;
  reference: string;
  description: string;
  unitCostP: number | null;
  quantity: number | null;
  valueGbp: number | null;
}

export interface PortfolioEvent {
  dt: IsoDate;
  sortKey: number;
  account: AccountId;
  kind: EventKind;
  stock: string;
  qty: number;
  /** Signed investor cash: +in, -out */
  cash: number;
  /** Increase to pool cost (positive = more cost basis) */
  costDelta: number;
  factor: number;
  /** Drop a fractional share (consolidation / whole-share demerger). */
  floorFractions?: boolean;
  childStock: string;
  note: string;
  rawDesc: string;
  reference: string;
  unitCostP: number | null;
}

/**
 * One purchase (or rights/spin-off receipt) for PAD 30-day hold.
 * Sells consume lots FIFO; P&L still uses average-cost pool.
 */
export interface HoldingLot {
  /** Trade date the shares were acquired (calendar day for PAD) */
  acquiredOn: IsoDate;
  qty: number;
  /** Cost attributed to this lot (£) — proportional, for display */
  costGbp: number;
  source: "BUY" | "RIGHTS" | "SPINOFF" | "OTHER";
  reference?: string;
}

export interface StockResult {
  account: AccountId;
  stock: string;
  buysQty: number;
  sellsQty: number;
  otherInQty: number;
  otherOutQty: number;
  totalCostIn: number;
  totalProceeds: number;
  corpCashIn: number;
  corpCashOut: number;
  realizedPnl: number;
  heldQty: number;
  heldCost: number;
  tradeCount: number;
  /** Open purchase lots (FIFO remaining) — each timed for PAD separately */
  openLots: HoldingLot[];
  warnings: string[];
  eventsLog: string[];
  /**
   * Sale proceeds of shares that arrived without a purchase on file (e.g. a
   * ShareSave transfer into the ISA). Left out of realised profit and of
   * performance cash flows: the file holds no cost for them.
   */
  excludedProceeds?: number;
}

export interface PortfolioSummary {
  totalRealizedPnl: number;
  totalHeldCost: number;
  openPositions: number;
  lines: number;
  /** Sum of StockResult.excludedProceeds (omitted when 0). */
  excludedProceeds?: number;
}

/** A sale (or the part of one) left out of profit and performance. */
export interface ExcludedSale {
  account: AccountId;
  stock: string;
  dt: IsoDate;
  reference: string;
  /** Proceeds left out (£). */
  cash: number;
}

export interface ProcessOutput {
  results: StockResult[];
  summary: PortfolioSummary;
  excludedSales: ExcludedSale[];
}
