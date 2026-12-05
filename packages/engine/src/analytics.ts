/**
 * Trade analytics — swing-pair detection, round-trip stats, regret/relief.
 * Pure functions over HL events + optional marks; no I/O.
 */

import type { PortfolioEvent } from "./types.js";

export type PricedLeg = {
  dt: string;
  stock: string;
  account: string;
  kind: "BUY" | "SELL";
  qty: number;
  /** £ per share (abs(cash) / qty). */
  priceGbp: number;
};

export type SwingPair = {
  stock: string;
  account: string;
  sellDate: string;
  buyDate: string;
  soldQty: number;
  /** Shares repurchaseable with sell proceeds at the buy price. */
  buyQtyFromProceeds: number;
  sellPriceGbp: number;
  buyPriceGbp: number;
  /** buyQtyFromProceeds − soldQty (positive = more shares after the round trip). */
  shareDelta: number;
  daysOpen: number;
  sellProceedsGbp: number;
};

export type PairStats = {
  pairCount: number;
  wins: number;
  losses: number;
  hitRate: number | null;
  totalShareDelta: number;
  avgShareDelta: number | null;
  avgDaysOpen: number | null;
};

export type RegretRow = {
  stock: string;
  sellDate: string;
  soldQty: number;
  sellPriceGbp: number;
  todayPriceGbp: number | null;
  /** qty × today − proceeds. Positive = left money on the table. */
  regretGbp: number | null;
  changePct: number | null;
};

function daysBetween(a: string, b: string): number {
  const t0 = Date.parse(`${a}T00:00:00Z`);
  const t1 = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return 0;
  return Math.max(0, Math.round((t1 - t0) / 86_400_000));
}

function legPrice(e: PortfolioEvent): number | null {
  if (!(e.qty > 1e-9)) return null;
  const px = Math.abs(e.cash) / e.qty;
  return Number.isFinite(px) && px > 0 ? px : null;
}

/** BUY/SELL legs with a usable £ price, oldest first. */
export function pricedLegs(events: PortfolioEvent[]): PricedLeg[] {
  const out: PricedLeg[] = [];
  for (const e of events) {
    if (e.kind !== "BUY" && e.kind !== "SELL") continue;
    const priceGbp = legPrice(e);
    if (priceGbp == null) continue;
    out.push({
      dt: e.dt,
      stock: e.stock,
      account: String(e.account),
      kind: e.kind,
      qty: e.qty,
      priceGbp,
    });
  }
  return out.sort((a, b) =>
    a.dt === b.dt ? a.stock.localeCompare(b.stock) : a.dt.localeCompare(b.dt),
  );
}

/**
 * Detect sell → later buy pairs per stock+account (FIFO on open sells).
 * Share delta uses sell proceeds ÷ buy price − sold qty.
 */
export function detectSwingPairs(
  events: PortfolioEvent[],
  opts?: { maxDaysOpen?: number },
): SwingPair[] {
  const maxDays = opts?.maxDaysOpen ?? 365;
  type OpenSell = {
    stock: string;
    account: string;
    dt: string;
    qty: number;
    priceGbp: number;
  };
  const open: OpenSell[] = [];
  const pairs: SwingPair[] = [];

  for (const leg of pricedLegs(events)) {
    if (leg.kind === "SELL") {
      open.push({
        stock: leg.stock,
        account: leg.account,
        dt: leg.dt,
        qty: leg.qty,
        priceGbp: leg.priceGbp,
      });
      continue;
    }

    let remaining = leg.qty;
    while (remaining > 1e-9) {
      const idx = open.findIndex(
        (s) => s.stock === leg.stock && s.account === leg.account,
      );
      if (idx < 0) break;
      const sell = open[idx]!;
      const days = daysBetween(sell.dt, leg.dt);
      if (days > maxDays) {
        open.splice(idx, 1);
        continue;
      }
      const matched = Math.min(remaining, sell.qty);
      const proceeds = matched * sell.priceGbp;
      const buyQtyFromProceeds = proceeds / leg.priceGbp;
      pairs.push({
        stock: leg.stock,
        account: leg.account,
        sellDate: sell.dt,
        buyDate: leg.dt,
        soldQty: matched,
        buyQtyFromProceeds,
        sellPriceGbp: sell.priceGbp,
        buyPriceGbp: leg.priceGbp,
        shareDelta: buyQtyFromProceeds - matched,
        daysOpen: days,
        sellProceedsGbp: proceeds,
      });
      sell.qty -= matched;
      remaining -= matched;
      if (sell.qty <= 1e-9) open.splice(idx, 1);
    }
  }

  return pairs;
}

export function summariseSwingPairs(pairs: SwingPair[]): PairStats {
  const wins = pairs.filter((p) => p.shareDelta > 1e-6).length;
  const losses = pairs.filter((p) => p.shareDelta < -1e-6).length;
  const n = pairs.length;
  const totalShareDelta = pairs.reduce((s, p) => s + p.shareDelta, 0);
  return {
    pairCount: n,
    wins,
    losses,
    hitRate: n > 0 ? wins / n : null,
    totalShareDelta,
    avgShareDelta: n > 0 ? totalShareDelta / n : null,
    avgDaysOpen: n > 0 ? pairs.reduce((s, p) => s + p.daysOpen, 0) / n : null,
  };
}

export function swingRecordByStock(
  pairs: SwingPair[],
): Array<{ stock: string; pairCount: number; totalShareDelta: number }> {
  const map = new Map<string, { pairCount: number; totalShareDelta: number }>();
  for (const p of pairs) {
    const cur = map.get(p.stock) ?? { pairCount: 0, totalShareDelta: 0 };
    cur.pairCount += 1;
    cur.totalShareDelta += p.shareDelta;
    map.set(p.stock, cur);
  }
  return [...map.entries()]
    .map(([stock, v]) => ({ stock, ...v }))
    .sort((a, b) => b.totalShareDelta - a.totalShareDelta);
}

/**
 * Regret / relief for the latest sell of each stock.
 * Positive regretGbp = left money on the table.
 */
export function regretLedger(
  events: PortfolioEvent[],
  todayPriceByStock: Record<string, number | null | undefined>,
): RegretRow[] {
  const sells = pricedLegs(events).filter((l) => l.kind === "SELL");
  const latest = new Map<string, PricedLeg>();
  for (const s of sells) latest.set(s.stock, s);

  const rows: RegretRow[] = [];
  for (const [stock, sell] of latest) {
    const today = todayPriceByStock[stock] ?? null;
    const changePct =
      today != null && sell.priceGbp > 0
        ? (today - sell.priceGbp) / sell.priceGbp
        : null;
    const regretGbp =
      today != null ? sell.qty * today - sell.qty * sell.priceGbp : null;
    rows.push({
      stock,
      sellDate: sell.dt,
      soldQty: sell.qty,
      sellPriceGbp: sell.priceGbp,
      todayPriceGbp: today,
      regretGbp,
      changePct,
    });
  }
  return rows.sort((a, b) => (b.regretGbp ?? 0) - (a.regretGbp ?? 0));
}

/** Buy → later sell FIFO round trips scored on £/share P&L. */
export function roundTripStats(events: PortfolioEvent[]): PairStats {
  type OpenBuy = {
    stock: string;
    account: string;
    dt: string;
    qty: number;
    priceGbp: number;
  };
  const open: OpenBuy[] = [];
  let wins = 0;
  let losses = 0;
  let n = 0;
  let signed = 0;
  let daysSum = 0;

  for (const leg of pricedLegs(events)) {
    if (leg.kind === "BUY") {
      open.push({
        stock: leg.stock,
        account: leg.account,
        dt: leg.dt,
        qty: leg.qty,
        priceGbp: leg.priceGbp,
      });
      continue;
    }
    let remaining = leg.qty;
    while (remaining > 1e-9) {
      const idx = open.findIndex(
        (b) => b.stock === leg.stock && b.account === leg.account,
      );
      if (idx < 0) break;
      const buy = open[idx]!;
      const matched = Math.min(remaining, buy.qty);
      const pnl = leg.priceGbp - buy.priceGbp;
      n += 1;
      daysSum += daysBetween(buy.dt, leg.dt);
      if (pnl > 1e-9) {
        wins += 1;
        signed += 1;
      } else if (pnl < -1e-9) {
        losses += 1;
        signed -= 1;
      }
      buy.qty -= matched;
      remaining -= matched;
      if (buy.qty <= 1e-9) open.splice(idx, 1);
    }
  }

  return {
    pairCount: n,
    wins,
    losses,
    hitRate: n > 0 ? wins / n : null,
    totalShareDelta: signed,
    avgShareDelta: n > 0 ? signed / n : null,
    avgDaysOpen: n > 0 ? daysSum / n : null,
  };
}
