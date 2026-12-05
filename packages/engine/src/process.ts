import { applySplitQuantity } from "./corporateActions.js";
import type {
  AccountId,
  ExcludedSale,
  HoldingLot,
  PortfolioEvent,
  PortfolioSummary,
  ProcessOutput,
  StockResult,
} from "./types.js";

interface Pool {
  qty: number;
  cost: number;
  lots: HoldingLot[];
}

function emptyResult(account: AccountId, stock: string): StockResult {
  return {
    account,
    stock,
    buysQty: 0,
    sellsQty: 0,
    otherInQty: 0,
    otherOutQty: 0,
    totalCostIn: 0,
    totalProceeds: 0,
    corpCashIn: 0,
    corpCashOut: 0,
    realizedPnl: 0,
    heldQty: 0,
    heldCost: 0,
    tradeCount: 0,
    openLots: [],
    warnings: [],
    eventsLog: [],
  };
}

function keyOf(account: AccountId, stock: string): string {
  return `${account}||${stock}`;
}

function pushLot(
  pool: Pool,
  lot: HoldingLot,
): void {
  if (lot.qty <= 1e-12) return;
  // Merge into last lot if same acquire date + source + ref (same-day multi-fills)
  const last = pool.lots[pool.lots.length - 1];
  if (
    last &&
    last.acquiredOn === lot.acquiredOn &&
    last.source === lot.source &&
    (last.reference ?? "") === (lot.reference ?? "")
  ) {
    last.qty += lot.qty;
    last.costGbp += lot.costGbp;
    return;
  }
  pool.lots.push({ ...lot });
}

/** FIFO consume qty from lots; returns cost removed from lots (for logging only). */
function consumeLotsFifo(pool: Pool, qty: number): number {
  let remaining = qty;
  let costRemoved = 0;
  while (remaining > 1e-12 && pool.lots.length > 0) {
    const lot = pool.lots[0];
    if (lot.qty <= remaining + 1e-12) {
      remaining -= lot.qty;
      costRemoved += lot.costGbp;
      pool.lots.shift();
    } else {
      const frac = remaining / lot.qty;
      costRemoved += lot.costGbp * frac;
      lot.costGbp *= 1 - frac;
      lot.qty -= remaining;
      remaining = 0;
    }
  }
  // Drop dust lots
  pool.lots = pool.lots.filter((l) => l.qty > 1e-9);
  return costRemoved;
}

function clearLots(pool: Pool): void {
  pool.lots = [];
}

function scaleLotQtys(pool: Pool, factor: number): void {
  for (const lot of pool.lots) {
    lot.qty *= factor;
  }
}

function scaleLotCosts(pool: Pool, factor: number): void {
  for (const lot of pool.lots) {
    lot.costGbp *= factor;
  }
}

export function processEvents(events: PortfolioEvent[]): ProcessOutput {
  const excludedSales: ExcludedSale[] = [];
  const pools = new Map<string, Pool>();
  const results = new Map<string, StockResult>();

  const getPool = (account: AccountId, stock: string): Pool => {
    const k = keyOf(account, stock);
    let p = pools.get(k);
    if (!p) {
      p = { qty: 0, cost: 0, lots: [] };
      pools.set(k, p);
    }
    return p;
  };

  const getRes = (account: AccountId, stock: string): StockResult => {
    const k = keyOf(account, stock);
    let r = results.get(k);
    if (!r) {
      r = emptyResult(account, stock);
      results.set(k, r);
    }
    return r;
  };

  for (const e of events) {
    const pool = getPool(e.account, e.stock);
    const r = getRes(e.account, e.stock);

    if (e.kind === "SPLIT") {
      if (pool.qty <= 1e-9) continue;
      const oldQ = pool.qty;
      const newQty = applySplitQuantity(oldQ, e.factor, e.floorFractions === true);
      const scale = oldQ > 0 ? newQty / oldQ : 1;
      pool.qty = newQty;
      // Cost stays on the whole shares. A later cash credit (the fraction
      // payment) reduces that cost; it is not a second disposal.
      if (newQty <= 1e-9) clearLots(pool);
      else scaleLotQtys(pool, scale);
      if (newQty >= oldQ - 1e-9) r.otherInQty += newQty - oldQ;
      else r.otherOutQty += oldQ - newQty;
      r.eventsLog.push(
        `${e.dt} SPLIT x${e.factor}: ${oldQ} → ${pool.qty} (${e.note}) [lots×${scale}]`,
      );
      continue;
    }

    if (e.kind === "RIGHTS") {
      if (e.qty === 0 && e.costDelta === 0) continue;
      // Rights attach to an existing holding — never invent a live line.
      if (pool.qty <= 1e-9) continue;
      pool.qty += e.qty;
      pool.cost += e.costDelta;
      pushLot(pool, {
        acquiredOn: e.dt,
        qty: e.qty,
        costGbp: e.costDelta,
        source: "RIGHTS",
        reference: e.reference || undefined,
      });
      r.otherInQty += e.qty;
      r.totalCostIn += e.costDelta;
      if (e.cash < 0) r.corpCashOut += -e.cash;
      r.eventsLog.push(
        `${e.dt} RIGHTS: +${e.qty} sh, cost £${e.costDelta.toFixed(2)} (${e.note}) [new lot]`,
      );
      continue;
    }

    if (e.kind === "BUY") {
      pool.qty += e.qty;
      pool.cost += e.costDelta;
      pushLot(pool, {
        acquiredOn: e.dt,
        qty: e.qty,
        costGbp: e.costDelta,
        source: "BUY",
        reference: e.reference || undefined,
      });
      r.buysQty += e.qty;
      r.totalCostIn += e.costDelta;
      r.tradeCount += 1;
      r.eventsLog.push(
        `${e.dt} BUY ${e.qty} @ ${e.unitCostP}p cash£${e.cash.toFixed(2)} pool=${pool.qty} cost£${pool.cost.toFixed(2)} [lot ${e.dt}]`,
      );
      continue;
    }

    if (e.kind === "SELL") {
      r.tradeCount += 1;
      if (pool.qty <= 1e-9) {
        // Shares that arrived without a purchase on file (a ShareSave transfer
        // into the ISA, say): no cost is known, so the sale counts toward
        // neither profit nor performance instead of showing as pure gain.
        r.warnings.push(
          `${e.dt}: sold ${e.qty} shares that arrived without a purchase (e.g. a ShareSave transfer); £${e.cash.toFixed(2)} left out of profit and performance`,
        );
        r.sellsQty += e.qty;
        r.excludedProceeds = (r.excludedProceeds ?? 0) + e.cash;
        excludedSales.push({ account: e.account, stock: e.stock, dt: e.dt, reference: e.reference, cash: e.cash });
        r.eventsLog.push(
          `${e.dt} SELL ${e.qty} NO PURCHASE ON FILE proceeds£${e.cash.toFixed(2)} left out of profit`,
        );
        continue;
      }

      let sellQty = e.qty;
      let cash = e.cash;
      if (sellQty > pool.qty + 1e-6) {
        // Only the shares the file has a cost for count; the rest arrived
        // without a purchase and are left out like a sale with no cost base.
        const based = e.cash * (pool.qty / sellQty);
        const excess = e.cash - based;
        r.warnings.push(
          `${e.dt}: sold ${sellQty} but the file shows ${pool.qty}; £${excess.toFixed(2)} for the extra shares left out of profit and performance`,
        );
        r.excludedProceeds = (r.excludedProceeds ?? 0) + excess;
        excludedSales.push({ account: e.account, stock: e.stock, dt: e.dt, reference: e.reference, cash: excess });
        sellQty = pool.qty;
        cash = based;
      }

      const avg = pool.cost / pool.qty;
      const costRemoved = avg * sellQty;
      const pnl = cash - costRemoved;
      pool.qty -= sellQty;
      pool.cost -= costRemoved;
      const lotCost = consumeLotsFifo(pool, sellQty);
      if (pool.qty < 1e-9) {
        pool.qty = 0;
        pool.cost = 0;
        clearLots(pool);
      }

      r.sellsQty += sellQty;
      r.totalProceeds += cash;
      r.realizedPnl += pnl;
      r.eventsLog.push(
        `${e.dt} SELL ${sellQty} proceeds£${cash.toFixed(2)} cost£${costRemoved.toFixed(2)} PnL£${pnl.toFixed(2)} pool=${pool.qty} [FIFO lots ~£${lotCost.toFixed(2)}]`,
      );
      continue;
    }

    if (e.kind === "TAKEOVER") {
      if (pool.qty <= 1e-9) continue;
      if (e.cash === 0) continue;
      const qty = pool.qty;
      const costRemoved = pool.cost;
      const pnl = e.cash - costRemoved;
      r.otherOutQty += qty;
      r.totalProceeds += e.cash;
      r.corpCashIn += e.cash;
      r.realizedPnl += pnl;
      r.eventsLog.push(
        `${e.dt} TAKEOVER: disposed ${qty} for £${e.cash.toFixed(2)} PnL£${pnl.toFixed(2)} (${e.note})`,
      );
      pool.qty = 0;
      pool.cost = 0;
      clearLots(pool);
      continue;
    }

    if (e.kind === "SPINOFF") {
      if (pool.qty <= 1e-9) continue;
      const parentPrice = e.unitCostP ?? 0;
      const childPrice = e.cash;
      const ratio = e.factor;
      if (!(ratio > 0)) continue;
      const childQty = applySplitQuantity(
        pool.qty,
        1 / ratio,
        e.floorFractions === true,
      );
      if (childQty <= 1e-9) continue;
      const parentMv = pool.qty * parentPrice;
      const childMv = childQty * childPrice;
      const totalMv = parentMv + childMv;
      let childCost = 0;
      let parentCost = pool.cost;
      if (totalMv > 0) {
        childCost = pool.cost * (childMv / totalMv);
        parentCost = pool.cost * (parentMv / totalMv);
      }
      const costFactor = pool.cost > 0 ? parentCost / pool.cost : 1;
      pool.cost = parentCost;
      scaleLotCosts(pool, costFactor);

      // Child lots: each parent lot gives its share of the whole child
      // shares, so the lots sum to the rounded entitlement and PAD dates carry.
      const childPool = getPool(e.account, e.childStock);
      const childShare = pool.qty > 0 ? childQty / pool.qty : 0;
      for (const lot of pool.lots) {
        const cQty = lot.qty * childShare;
        const cCost = childQty > 0 ? childCost * (cQty / childQty) : 0;
        pushLot(childPool, {
          acquiredOn: lot.acquiredOn,
          qty: cQty,
          costGbp: cCost,
          source: "SPINOFF",
          reference: e.reference || undefined,
        });
      }
      childPool.qty += childQty;
      childPool.cost += childCost;

      const cr = getRes(e.account, e.childStock);
      cr.otherInQty += childQty;
      cr.totalCostIn += childCost;
      r.eventsLog.push(
        `${e.dt} SPINOFF → ${e.childStock}: ${childQty} sh, cost £${childCost.toFixed(2)} (${e.note}) [lots inherited dates]`,
      );
      cr.eventsLog.push(
        `${e.dt} SPINOFF from ${e.stock}: +${childQty} sh, cost £${childCost.toFixed(2)}`,
      );
      continue;
    }

    if (e.kind === "WRITEOFF") {
      if (pool.qty <= 1e-9 && e.cash === 0) continue;
      if (pool.qty <= 1e-9) {
        r.totalProceeds += e.cash;
        r.corpCashIn += e.cash;
        r.realizedPnl += e.cash;
        r.eventsLog.push(`${e.dt} WRITEOFF residual cash £${e.cash.toFixed(2)}`);
        continue;
      }
      const qty = pool.qty;
      const costRemoved = pool.cost;
      const pnl = e.cash - costRemoved;
      r.otherOutQty += qty;
      r.totalProceeds += e.cash;
      r.corpCashIn += e.cash;
      r.realizedPnl += pnl;
      r.eventsLog.push(
        `${e.dt} WRITEOFF: closed ${qty}, cash £${e.cash.toFixed(2)}, PnL £${pnl.toFixed(2)}`,
      );
      pool.qty = 0;
      pool.cost = 0;
      clearLots(pool);
      continue;
    }

    if (e.kind === "DIST") {
      if (e.cash === 0) continue;
      // A fraction credit belongs to whoever still held the shares. A later
      // purchase must not pick up a cash credit dated before it.
      if (pool.qty <= 1e-9 && pool.cost <= 1e-9) continue;
      const cash = e.cash;
      if (pool.cost >= cash) {
        const factor = pool.cost > 0 ? (pool.cost - cash) / pool.cost : 1;
        pool.cost -= cash;
        scaleLotCosts(pool, factor);
        r.corpCashIn += cash;
        r.eventsLog.push(
          `${e.dt} DIST £${cash.toFixed(2)} reduces cost → £${pool.cost.toFixed(2)}`,
        );
      } else {
        const excess = cash - pool.cost;
        r.corpCashIn += cash;
        r.realizedPnl += excess;
        r.totalProceeds += excess;
        pool.cost = 0;
        scaleLotCosts(pool, 0);
        r.eventsLog.push(
          `${e.dt} DIST £${cash.toFixed(2)}: excess gain £${excess.toFixed(2)}`,
        );
      }
      continue;
    }

    if (e.kind === "IPO_FEE") {
      r.warnings.push(`${e.dt}: ${e.note}`);
      const add = e.costDelta;
      pool.cost += add;
      r.totalCostIn += add;
      r.corpCashOut += -e.cash;
      // Spread fee across open lots by qty
      const totalQ = pool.lots.reduce((s, l) => s + l.qty, 0);
      if (totalQ > 1e-12 && add !== 0) {
        for (const lot of pool.lots) {
          lot.costGbp += add * (lot.qty / totalQ);
        }
      }
      r.eventsLog.push(
        `${e.dt} IPO_FEE £${e.costDelta.toFixed(2)} added to cost (${e.note})`,
      );
    }
  }

  for (const [k, pool] of pools) {
    const [account, stock] = k.split("||");
    const r = getRes(account, stock);
    if (pool.qty < 1e-9) {
      r.heldQty = 0;
      r.heldCost = 0;
      r.openLots = [];
    } else {
      r.heldQty = pool.qty;
      r.heldCost = pool.cost;
      // Normalize lot qty dust; ensure lot qty sum ≈ held
      r.openLots = pool.lots
        .filter((l) => l.qty > 1e-9)
        .map((l) => ({
          acquiredOn: l.acquiredOn,
          qty: round6(l.qty),
          costGbp: round2(l.costGbp),
          source: l.source,
          reference: l.reference,
        }));
    }
  }

  const list = [...results.values()].filter(
    (r) =>
      r.tradeCount > 0 ||
      r.buysQty > 0 ||
      r.sellsQty > 0 ||
      r.otherInQty > 0 ||
      r.otherOutQty > 0 ||
      r.totalCostIn > 0 ||
      r.totalProceeds > 0 ||
      Math.abs(r.realizedPnl) > 0.001 ||
      r.heldQty > 0,
  );

  list.sort((a, b) =>
    a.account === b.account
      ? a.stock.localeCompare(b.stock)
      : a.account.localeCompare(b.account),
  );

  const summary: PortfolioSummary = {
    totalRealizedPnl: round2(list.reduce((s, r) => s + r.realizedPnl, 0)),
    totalHeldCost: round2(list.reduce((s, r) => s + r.heldCost, 0)),
    openPositions: list.filter((r) => r.heldQty > 1e-6).length,
    lines: list.length,
  };
  const excluded = round2(list.reduce((s, r) => s + (r.excludedProceeds ?? 0), 0));
  if (excluded > 0) summary.excludedProceeds = excluded;

  for (const r of list) {
    r.heldCost = round2(r.heldCost);
    r.totalCostIn = round2(r.totalCostIn);
    r.totalProceeds = round2(r.totalProceeds);
    r.realizedPnl = round2(r.realizedPnl);
    if (r.excludedProceeds != null) r.excludedProceeds = round2(r.excludedProceeds);
    r.corpCashIn = round2(r.corpCashIn);
    r.corpCashOut = round2(r.corpCashOut);
    r.heldQty = round6(r.heldQty);
    r.buysQty = round6(r.buysQty);
    r.sellsQty = round6(r.sellsQty);
    if (!r.openLots) r.openLots = [];
  }

  return { results: list, summary, excludedSales };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
