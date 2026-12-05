/**
 * Synthetic equity curve from HL transactions.
 */
import { applySplitQuantity, STOCK_SPLITS } from "./corporateActions.js";
import { buildEvents } from "./events.js";
import { processEvents } from "./process.js";
import type { ExcludedSale, IsoDate, PortfolioEvent, RawTransaction } from "./types.js";
import type { EquityPoint, PerformanceReport } from "./performanceTypes.js";
import { excludedFor, excludedSaleCash, tradeToInvestorCash } from "./performanceCashflows.js";

/**
 * Synthetic portfolio value path from trades.
 * Intermediate points use mark-to-today (£/share) when provided, else cost proxy.
 * Terminal MV can be forced to true open book market value.
 * Walks the same event stream as the cost-basis engine so splits, rights,
 * takeovers, spin-offs, write-offs, distributions and IPO fees move the path.
 */
export function buildEquityCurveFromTransactions(
  txns: RawTransaction[],
  args: {
    asOf: IsoDate;
    /** stock name → £ per share (today's marks) */
    marksGbpPerShare?: Record<string, number>;
    /** stock name → day → £ per share from historical tape */
    historicalGbpPerShare?: Record<string, Map<string, number>>;
    /** Override final market value (true open book) */
    terminalMarketValue?: number;
    /** Sales to leave out, worked out per person (see cashflowsFromTransactions). */
    excludedSales?: ExcludedSale[];
  },
): {
  points: EquityPoint[];
  valuationMethod: PerformanceReport["valuationMethod"];
  /** Share of holding valuations taken from a real close on the day. */
  pricedFromHistory: number | null;
} {
  const marks = args.marksGbpPerShare ?? {};
  const historical = args.historicalGbpPerShare ?? {};
  type Pos = { stock: string; qty: number; cost: number; lastPx: number };
  const pos = new Map<string, Pos>();
  const getPos = (account: string, stock: string): Pos => {
    const key = `${account}||${stock}`;
    let p = pos.get(key);
    if (!p) {
      p = { stock, qty: 0, cost: 0, lastPx: 0 };
      pos.set(key, p);
    }
    return p;
  };

  // Today's marks are per post-split share; pre-split quantities must be scaled
  // by the splits still ahead of `date` so the mark-to-today path is continuous.
  const futureSplitFactor = (stock: string, date: IsoDate): number => {
    let f = 1;
    for (const s of STOCK_SPLITS) {
      if (s.stock === stock && s.date > date) f *= s.factor;
    }
    return f;
  };

  const events = buildEvents(txns);
  // Sales of shares that arrived without a purchase are not returns.
  const excluded = excludedSaleCash(args.excludedSales ?? processEvents(events).excludedSales);
  const byDate = new Map<string, PortfolioEvent[]>();
  for (const e of events) {
    const list = byDate.get(e.dt) ?? [];
    list.push(e);
    byDate.set(e.dt, list);
  }

  let usedMark = false;
  let usedCost = false;
  let usedHistorical = false;
  let historicalValuations = 0;
  let otherValuations = 0;

  function closeOnDay(stock: string, date: IsoDate): number | null {
    const byDay = historical[stock];
    if (!byDay || byDay.size === 0) return null;
    const direct = byDay.get(date);
    if (direct != null && direct > 0) return direct;
    let best: string | null = null;
    for (const d of byDay.keys()) {
      if (d <= date && (best == null || d > best)) best = d;
    }
    if (!best) return null;
    const px = byDay.get(best);
    return px != null && px > 0 ? px : null;
  }

  function valueBook(date: IsoDate): { mv: number; cost: number } {
    let mv = 0;
    let cost = 0;
    for (const p of pos.values()) {
      if (p.qty <= 1e-9) continue;
      cost += p.cost;
      const hist = closeOnDay(p.stock, date);
      if (hist != null) {
        mv += p.qty * hist * futureSplitFactor(p.stock, date);
        usedHistorical = true;
        historicalValuations += 1;
        continue;
      }
      otherValuations += 1;
      const mark = marks[p.stock];
      if (mark != null && mark > 0 && Number.isFinite(mark)) {
        mv += p.qty * mark * futureSplitFactor(p.stock, date);
        usedMark = true;
      } else if (p.lastPx > 0) {
        mv += p.qty * p.lastPx;
        usedCost = true;
      } else {
        mv += p.cost;
        usedCost = true;
      }
    }
    return { mv, cost };
  }

  function applyEvent(e: PortfolioEvent): number {
    const p = getPos(e.account, e.stock);
    switch (e.kind) {
      case "BUY":
      case "SELL": {
        const val = Math.abs(e.cash);
        const qty = Math.abs(e.qty);
        if (qty > 1e-9 && val > 0) p.lastPx = val / qty;
        else if (e.unitCostP != null && e.unitCostP > 0) p.lastPx = e.unitCostP / 100;
        if (e.kind === "BUY") {
          p.qty += qty;
          p.cost += val;
        } else if (p.qty > 1e-9) {
          // Average-cost reduce
          const frac = Math.min(qty, p.qty) / p.qty;
          p.cost *= 1 - frac;
          p.qty = Math.max(0, p.qty - qty);
        }
        return tradeToInvestorCash(e.kind, val) - excludedFor(e, excluded);
      }
      case "SPLIT":
        if (p.qty > 1e-9) {
          const next = applySplitQuantity(p.qty, e.factor, e.floorFractions === true);
          if (p.lastPx > 0 && e.factor > 0) p.lastPx /= e.factor;
          p.qty = next;
        }
        return 0;
      case "RIGHTS":
        if (p.qty <= 1e-9 || (e.qty === 0 && e.costDelta === 0)) return 0;
        p.qty += e.qty;
        p.cost += e.costDelta;
        return e.cash;
      case "TAKEOVER":
        if (p.qty <= 1e-9 || e.cash === 0) return 0;
        p.qty = 0;
        p.cost = 0;
        return e.cash;
      case "WRITEOFF":
        if (p.qty <= 1e-9 && e.cash === 0) return 0;
        p.qty = 0;
        p.cost = 0;
        return e.cash;
      case "DIST":
        if (e.cash === 0 || (p.qty <= 1e-9 && p.cost <= 1e-9)) return 0;
        p.cost = Math.max(0, p.cost - e.cash);
        return e.cash;
      case "IPO_FEE":
        p.cost += e.costDelta;
        return e.cash;
      case "SPINOFF": {
        if (p.qty <= 1e-9 || !(e.factor > 0)) return 0;
        const parentPrice = e.unitCostP ?? 0;
        const childPrice = e.cash;
        const childQty = applySplitQuantity(
          p.qty,
          1 / e.factor,
          e.floorFractions === true,
        );
        if (childQty <= 1e-9) return 0;
        const parentMv = p.qty * parentPrice;
        const childMv = childQty * childPrice;
        const totalMv = parentMv + childMv;
        const childCost = totalMv > 0 ? p.cost * (childMv / totalMv) : 0;
        p.cost -= childCost;
        if (parentPrice > 0) p.lastPx = parentPrice;
        const child = getPos(e.account, e.childStock);
        child.qty += childQty;
        child.cost += childCost;
        if (childPrice > 0) child.lastPx = childPrice;
        return 0;
      }
    }
  }

  const points: EquityPoint[] = [];
  const dates = [...byDate.keys()].sort();

  for (const date of dates) {
    let external = 0;
    for (const e of byDate.get(date)!) {
      external += applyEvent(e);
    }
    const { mv, cost } = valueBook(date);
    points.push({
      date,
      marketValue: Math.max(0, mv),
      heldCost: Math.max(0, cost),
      externalCash: external,
    });
  }

  // Ensure asOf terminal point
  const { mv, cost } = valueBook(args.asOf);
  const terminalMv =
    args.terminalMarketValue != null && args.terminalMarketValue > 0
      ? args.terminalMarketValue
      : mv;
  const last = points[points.length - 1];
  if (!last || last.date !== args.asOf) {
    points.push({
      date: args.asOf,
      marketValue: Math.max(0, terminalMv),
      heldCost: Math.max(0, cost),
      externalCash: 0,
    });
  } else {
    last.marketValue = Math.max(0, terminalMv);
    last.heldCost = Math.max(0, cost);
  }

  let valuationMethod: PerformanceReport["valuationMethod"] = "cost_proxy";
  if (usedHistorical && !usedMark && !usedCost) valuationMethod = "historical";
  else if (usedHistorical && (usedMark || usedCost)) valuationMethod = "mixed";
  else if (usedMark && usedCost) valuationMethod = "mixed";
  else if (usedMark) valuationMethod = "mark_to_today";

  const valued = historicalValuations + otherValuations;
  return { points, valuationMethod, pricedFromHistory: valued > 0 ? historicalValuations / valued : null };
}
