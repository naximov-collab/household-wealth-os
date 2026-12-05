import { canonicalStock, isTradeRef } from "./canonical.js";
import {
  CAPITAL_DISTRIBUTIONS,
  IPO_ALLOTMENTS,
  ipoAllotmentQty,
  RIGHTS_ISSUES,
  SPINOFFS,
  STOCK_SPLITS,
  TAKEOVERS,
  WRITEOFFS,
} from "./corporateActions.js";
import type { AccountId, PortfolioEvent, RawTransaction } from "./types.js";

/** Hardcoded CAs belong only to books that actually traded that name. */
function accountTradedStock(
  txns: RawTransaction[],
  account: AccountId,
  stock: string,
): boolean {
  for (const t of txns) {
    if (t.account !== account || !isTradeRef(t.reference)) continue;
    if (canonicalStock(t.description) === stock) return true;
  }
  return false;
}

export function buildEvents(txns: RawTransaction[]): PortfolioEvent[] {
  const events: PortfolioEvent[] = [];

  for (const t of txns) {
    if (!isTradeRef(t.reference) || !t.tradeDate) continue;
    const stock = canonicalStock(t.description);
    const qty = t.quantity ?? 0;
    const val = t.valueGbp ?? 0;
    const side = t.reference[0] === "B" ? "BUY" : "SELL";
    if (side === "BUY") {
      events.push({
        dt: t.tradeDate,
        sortKey: 50,
        account: t.account,
        kind: "BUY",
        stock,
        qty,
        cash: val,
        costDelta: -val,
        factor: 1,
        childStock: "",
        note: "BUY",
        rawDesc: t.description,
        reference: t.reference,
        unitCostP: t.unitCostP,
      });
    } else {
      events.push({
        dt: t.tradeDate,
        sortKey: 50,
        account: t.account,
        kind: "SELL",
        stock,
        qty,
        cash: val,
        costDelta: 0,
        factor: 1,
        childStock: "",
        note: "SELL",
        rawDesc: t.description,
        reference: t.reference,
        unitCostP: t.unitCostP,
      });
    }
  }

  for (const t of txns) {
    const rule = IPO_ALLOTMENTS[t.reference];
    if (!rule || !t.tradeDate) continue;
    const val = t.valueGbp ?? 0;
    const qty = ipoAllotmentQty(val, rule.priceGbp);
    if (qty != null) {
      // HL lists the IPO allocation as a cash debit with no share count; the
      // shares are real (HL holds them), so it is a purchase at the IPO price.
      events.push({
        dt: t.tradeDate,
        sortKey: 50,
        account: t.account,
        kind: "BUY",
        stock: rule.stock,
        qty,
        cash: val,
        costDelta: -val,
        factor: 1,
        childStock: "",
        note: `${rule.stock} IPO allocation: ${qty} @ £${rule.priceGbp}`,
        rawDesc: t.description,
        reference: t.reference,
        unitCostP: Math.round(rule.priceGbp * 100 * 10_000) / 10_000,
      });
      continue;
    }
    events.push({
      dt: t.tradeDate,
      sortKey: 60,
      account: t.account,
      kind: "IPO_FEE",
      stock: rule.stock,
      qty: 0,
      cash: val,
      costDelta: -val,
      factor: 1,
      childStock: "",
      note: `${rule.stock} IPO payment £${Math.abs(val).toFixed(2)} does not match whole shares at £${rule.priceGbp}; added to cost, check the share count`,
      rawDesc: t.description,
      reference: t.reference,
      unitCostP: null,
    });
  }

  const accounts = [...new Set(txns.map((t) => t.account))].sort();

  for (const split of STOCK_SPLITS) {
    for (const acc of accounts) {
      if (!accountTradedStock(txns, acc, split.stock)) continue;
      events.push({
        dt: split.date,
        sortKey: 10,
        account: acc,
        kind: "SPLIT",
        stock: split.stock,
        qty: 0,
        cash: 0,
        costDelta: 0,
        factor: split.factor,
        floorFractions: split.floorFraction === true,
        childStock: "",
        note: split.note,
        rawDesc: "",
        reference: "",
        unitCostP: null,
      });
    }
  }

  for (const r of RIGHTS_ISSUES) {
    for (const acc of accounts) {
      if (!accountTradedStock(txns, acc, r.stock)) continue;
      const active = acc === r.account;
      events.push({
        dt: r.date,
        sortKey: 40,
        account: acc,
        kind: "RIGHTS",
        stock: r.stock,
        qty: active ? r.newShares : 0,
        cash: active ? -r.cashPaidGbp : 0,
        costDelta: active ? r.cashPaidGbp : 0,
        factor: 1,
        childStock: "",
        note: r.note,
        rawDesc: "",
        reference: "",
        unitCostP: null,
      });
    }
  }

  for (const t of TAKEOVERS) {
    for (const acc of accounts) {
      if (!accountTradedStock(txns, acc, t.stock)) continue;
      events.push({
        dt: t.date,
        sortKey: 70,
        account: acc,
        kind: "TAKEOVER",
        stock: t.stock,
        qty: 0,
        cash: acc === t.account ? t.cashGbp : 0,
        costDelta: 0,
        factor: 1,
        childStock: "",
        note: t.note,
        rawDesc: "",
        reference: "",
        unitCostP: null,
      });
    }
  }

  for (const sp of SPINOFFS) {
    for (const acc of accounts) {
      if (!accountTradedStock(txns, acc, sp.parent)) continue;
      events.push({
        dt: sp.date,
        sortKey: 30,
        account: acc,
        kind: "SPINOFF",
        stock: sp.parent,
        qty: 0,
        cash: sp.childPriceGbp, // carrier for child price
        costDelta: 0,
        factor: sp.ratioParentToChild,
        floorFractions: sp.wholeShares === true,
        childStock: sp.child,
        note: sp.note,
        rawDesc: "",
        reference: "",
        unitCostP: sp.parentPriceGbp, // carrier for parent price
      });
    }
  }

  for (const w of WRITEOFFS) {
    for (const acc of accounts) {
      if (!accountTradedStock(txns, acc, w.stock)) continue;
      events.push({
        dt: w.date,
        sortKey: 80,
        account: acc,
        kind: "WRITEOFF",
        stock: w.stock,
        qty: 0,
        cash: acc === w.account ? w.cashGbp : 0,
        costDelta: 0,
        factor: 1,
        childStock: "",
        note: w.note,
        rawDesc: "",
        reference: "",
        unitCostP: null,
      });
    }
  }

  for (const d of CAPITAL_DISTRIBUTIONS) {
    for (const acc of accounts) {
      if (!accountTradedStock(txns, acc, d.stock)) continue;
      events.push({
        dt: d.date,
        sortKey: 75,
        account: acc,
        kind: "DIST",
        stock: d.stock,
        qty: 0,
        cash: acc === d.account ? d.cashGbp : 0,
        costDelta: 0,
        factor: 1,
        childStock: "",
        note: d.note,
        rawDesc: "",
        reference: "",
        unitCostP: null,
      });
    }
  }

  events.sort((a, b) => {
    if (a.dt !== b.dt) return a.dt < b.dt ? -1 : 1;
    if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
    if (a.account !== b.account) return a.account < b.account ? -1 : 1;
    if (a.stock !== b.stock) return a.stock < b.stock ? -1 : 1;
    return a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0;
  });

  return events;
}
