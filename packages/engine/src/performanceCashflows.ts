/**
 * Cashflow construction, contribution & allocation helpers.
 */
import { buildEvents } from "./events.js";
import { processEvents } from "./process.js";
import type { ExcludedSale, IsoDate, PortfolioEvent, RawTransaction } from "./types.js";
import type {
  AllocationRow,
  Cashflow,
  ContributionRow,
} from "./performanceTypes.js";

/**
 * Normalise trade cash to investor-signed external flow.
 * BUY = money into portfolio (negative); SELL = money out (positive).
 */
export function tradeToInvestorCash(
  side: "BUY" | "SELL",
  valueGbp: number,
): number {
  const mag = Math.abs(valueGbp);
  return side === "BUY" ? -mag : mag;
}

/** Key a sale the same way in the processor's list and the event stream. */
function saleKey(account: string, reference: string, dt: string): string {
  return `${account}|${reference}|${dt}`;
}

/** £ left out per sale: shares sold that arrived without a purchase on file. */
export function excludedSaleCash(sales: ExcludedSale[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sales) {
    const k = saleKey(s.account, s.reference, s.dt);
    out.set(k, (out.get(k) ?? 0) + s.cash);
  }
  return out;
}

/** The excluded part of one SELL event's cash (0 for a normal sale). */
export function excludedFor(e: PortfolioEvent, excluded: Map<string, number> | undefined): number {
  if (!excluded || e.kind !== "SELL") return 0;
  return excluded.get(saleKey(e.account, e.reference, e.dt)) ?? 0;
}

/** Cashflows from portfolio events + terminal market value. */
export function cashflowsFromEvents(
  events: PortfolioEvent[],
  terminal: { date: IsoDate; amount: number },
  /** Sales left out of performance (from processEvents), by excludedSaleCash. */
  excluded?: Map<string, number>,
): Cashflow[] {
  const flows: Cashflow[] = [];

  for (const e of events) {
    if (e.cash === 0) continue;
    if (e.kind === "BUY") {
      flows.push({
        date: e.dt,
        amount: tradeToInvestorCash("BUY", e.cash),
        label: `BUY ${e.stock}`,
      });
    } else if (e.kind === "SELL") {
      // Shares that arrived without a purchase: their sale is not a return.
      const amount = tradeToInvestorCash("SELL", e.cash) - excludedFor(e, excluded);
      if (amount > 0.005) {
        flows.push({
          date: e.dt,
          amount,
          label: `SELL ${e.stock}`,
        });
      }
    } else if (e.kind === "TAKEOVER" || e.kind === "WRITEOFF") {
      // Cash paid out to the investor when the line is closed by the issuer
      flows.push({
        date: e.dt,
        amount: Math.abs(e.cash),
        label: `${e.kind} ${e.stock}`,
      });
    } else if (e.kind === "RIGHTS" && e.cash !== 0) {
      // cash often negative when paying for rights
      flows.push({
        date: e.dt,
        amount: e.cash < 0 ? e.cash : -Math.abs(e.cash),
        label: `RIGHTS ${e.stock}`,
      });
    } else if (e.kind === "DIST" && e.cash !== 0) {
      flows.push({
        date: e.dt,
        amount: Math.abs(e.cash),
        label: `DIST ${e.stock}`,
      });
    } else if (e.kind === "IPO_FEE" && e.cash !== 0) {
      flows.push({
        date: e.dt,
        amount: -Math.abs(e.cash),
        label: "IPO fee",
      });
    }
  }

  if (terminal.amount > 0) {
    flows.push({
      date: terminal.date,
      amount: terminal.amount,
      label: "Terminal market value",
    });
  }

  return flows.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Build from raw HL rows via the same event stream as process, so corporate
 * cash (rights paid, takeover/write-off proceeds, IPO fee) matches cost basis.
 */
export function cashflowsFromTransactions(
  txns: RawTransaction[],
  terminal: { date: IsoDate; amount: number },
  /**
   * Sales to leave out, when `txns` mixes several people's books: work them
   * out per person with excludedSalesFor (one person's pool must not cover
   * another's sale). Omitted: worked out from `txns` as one book.
   */
  excludedSales?: ExcludedSale[],
): Cashflow[] {
  const events = buildEvents(txns);
  return cashflowsFromEvents(
    events,
    terminal,
    excludedSaleCash(excludedSales ?? processEvents(events).excludedSales),
  );
}

/** Sales in one person's book that are left out of profit and performance. */
export function excludedSalesFor(txns: RawTransaction[]): ExcludedSale[] {
  return processEvents(buildEvents(txns)).excludedSales;
}

export function contributionAnalysis(
  rows: Array<{
    key: string;
    label: string;
    account: string;
    owner?: string;
    realizedPnl: number;
    heldCost: number;
    marketValue: number;
  }>,
): ContributionRow[] {
  const totalMv = rows.reduce((s, r) => s + Math.max(r.marketValue, 0), 0);
  return rows
    .map((r) => {
      const unrealisedPnl = r.marketValue - r.heldCost;
      return {
        key: r.key,
        label: r.label,
        account: r.account,
        owner: r.owner,
        realizedPnl: r.realizedPnl,
        unrealisedPnl,
        totalContribution: r.realizedPnl + unrealisedPnl,
        marketValue: r.marketValue,
        heldCost: r.heldCost,
        weight: totalMv > 0 ? Math.max(r.marketValue, 0) / totalMv : 0,
      };
    })
    .sort((a, b) => b.totalContribution - a.totalContribution);
}

export function allocationFromAmounts(
  items: Array<{ key: string; label: string; amount: number }>,
): AllocationRow[] {
  const positive = items.filter((i) => i.amount > 0);
  const sum = positive.reduce((s, i) => s + i.amount, 0);
  if (sum <= 0) return [];
  return positive
    .map((i) => ({
      key: i.key,
      label: i.label,
      amount: i.amount,
      weight: i.amount / sum,
    }))
    .sort((a, b) => b.amount - a.amount);
}

