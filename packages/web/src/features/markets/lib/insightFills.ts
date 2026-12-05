/**
 * Closed names, own-fill timing, and dead-money reads from events + lots.
 */

import type { PortfolioEvent } from "@investment-tracker/engine";
import { lookupTicker } from "@investment-tracker/shared";
import { tickerGroupKey } from "@/features/markets/lib/groupByTicker";
import {
  gbpPerShareFromEvent,
  monthlyDeployGbp,
  monthsBetween,
  type InsightCopy,
} from "@/features/markets/lib/insightSignals";
import type { ThesisNote, ThesisStatus } from "@/features/markets/lib/insightsStore";
import {
  isOpenHolding,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";

export type ClosedName = {
  key: string;
  stock: string;
  ticker: string | null;
  lastSellDate: string | null;
  lastSellPriceGbp: number | null;
  realizedPnl: number;
};

function lastSellsByStock(
  events: PortfolioEvent[],
): Map<string, { date: string; priceGbp: number | null; stock: string }> {
  const map = new Map<string, { date: string; priceGbp: number | null; stock: string }>();
  for (const e of events) {
    if (e.kind !== "SELL" || e.qty <= 1e-9) continue;
    const key = tickerGroupKey(e.stock);
    const prev = map.get(key);
    if (prev && prev.date >= e.dt) continue;
    map.set(key, {
      date: e.dt,
      priceGbp: gbpPerShareFromEvent(e),
      stock: e.stock,
    });
  }
  return map;
}

export function listClosedNames(
  holdings: TaggedHolding[],
  events: PortfolioEvent[],
): ClosedName[] {
  const sells = lastSellsByStock(events);
  const byKey = new Map<string, ClosedName>();
  for (const h of holdings) {
    if (isOpenHolding(h)) continue;
    if (h.sellsQty <= 1e-9 && h.realizedPnl === 0) continue;
    const key = tickerGroupKey(h.stock);
    const sell = sells.get(key);
    const cur = byKey.get(key);
    if (!cur) {
      byKey.set(key, {
        key,
        stock: h.stock,
        ticker: lookupTicker(h.stock)?.ticker ?? null,
        lastSellDate: sell?.date ?? null,
        lastSellPriceGbp: sell?.priceGbp ?? null,
        realizedPnl: h.realizedPnl,
      });
      continue;
    }
    cur.realizedPnl += h.realizedPnl;
    if (sell && (!cur.lastSellDate || sell.date > cur.lastSellDate)) {
      cur.lastSellDate = sell.date;
      cur.lastSellPriceGbp = sell.priceGbp;
    }
  }
  return [...byKey.values()].sort((a, b) =>
    (b.lastSellDate ?? "").localeCompare(a.lastSellDate ?? ""),
  );
}

type TimingRow = InsightCopy & { stock: string; key: string };

export function readFillTiming(events: PortfolioEvent[]): TimingRow[] {
  const byKey = new Map<string, { stock: string; buys: PortfolioEvent[]; sells: PortfolioEvent[] }>();
  for (const e of events) {
    if (e.kind !== "BUY" && e.kind !== "SELL") continue;
    if (e.qty <= 1e-9) continue;
    const key = tickerGroupKey(e.stock);
    const cur = byKey.get(key) ?? { stock: e.stock, buys: [], sells: [] };
    if (e.kind === "BUY") cur.buys.push(e);
    else cur.sells.push(e);
    byKey.set(key, cur);
  }
  const out: TimingRow[] = [];
  for (const [key, g] of byKey) {
    const buys = [...g.buys].sort((a, b) => a.dt.localeCompare(b.dt));
    const sells = [...g.sells].sort((a, b) => a.dt.localeCompare(b.dt));
    const firstPx = buys[0] ? gbpPerShareFromEvent(buys[0]) : null;
    const laterPx = buys
      .slice(1)
      .map(gbpPerShareFromEvent)
      .filter((n): n is number => n != null);
    const avgLater =
      laterPx.length > 0
        ? laterPx.reduce((s, n) => s + n, 0) / laterPx.length
        : null;

    if (firstPx != null && avgLater != null && laterPx.length > 0) {
      const cheaper = avgLater < firstPx * 0.97;
      const dearer = avgLater > firstPx * 1.03;
      if (cheaper) {
        out.push({
          key,
          stock: g.stock,
          signal: "Later buys were cheaper than the first",
          tone: "accent",
          why: `${g.stock}: you added below the first fill. Averaging down can be a plan — this is the fact, not a verdict.`,
        });
      } else if (dearer) {
        out.push({
          key,
          stock: g.stock,
          signal: "Later buys were dearer than the first",
          tone: "warn",
          why: `${g.stock}: later fills paid more than the first. You may have added after the name rose.`,
        });
      }
    }

    if (sells.length >= 2) {
      const last = gbpPerShareFromEvent(sells[sells.length - 1]);
      const earlier = gbpPerShareFromEvent(sells[0]);
      if (last != null && earlier != null && last < earlier * 0.97) {
        out.push({
          key: `${key}-sell`,
          stock: g.stock,
          signal: "Last sale was cheaper than an earlier one",
          tone: "warn",
          why: `${g.stock}: the later sell fetched less than an earlier sell. Could be topping out — or a planned exit.`,
        });
      }
    }
  }
  return out.slice(0, 6);
}

type DeadMoneyRow = InsightCopy & {
  key: string;
  stock: string;
  monthsHeld: number;
  simpleReturn: number | null;
  muted: boolean;
};

function futureValueAnnuity(monthly: number, months: number, annual: number): number {
  const r = annual / 12;
  if (months <= 0) return 0;
  if (Math.abs(r) < 1e-9) return monthly * months;
  return monthly * ((Math.pow(1 + r, months) - 1) / r);
}

export function readDeadMoney(args: {
  holdings: TaggedHolding[];
  marketValueOf: (owner: string, account: string, stock: string) => number | null;
  thesis: Map<string, ThesisNote>;
  asOf: string;
  events?: PortfolioEvent[];
}): DeadMoneyRow[] {
  const firstBuy = new Map<string, string>();
  for (const e of args.events ?? []) {
    if (e.kind !== "BUY" || e.qty <= 1e-9) continue;
    const key = tickerGroupKey(e.stock);
    const prev = firstBuy.get(key);
    if (!prev || e.dt < prev) firstBuy.set(key, e.dt);
  }

  const byKey = new Map<
    string,
    { stock: string; cost: number; mv: number; first: string | null; thesis?: ThesisStatus }
  >();
  for (const h of args.holdings.filter(isOpenHolding)) {
    const key = tickerGroupKey(h.stock);
    const mv = args.marketValueOf(h.owner, h.account, h.stock) ?? h.heldCost;
    const lotFirst = [...(h.openLots ?? [])].map((l) => l.acquiredOn).sort()[0];
    const cur = byKey.get(key) ?? {
      stock: h.stock,
      cost: 0,
      mv: 0,
      first: firstBuy.get(key) ?? lotFirst ?? null,
      thesis: args.thesis.get(key)?.status,
    };
    cur.cost += h.heldCost;
    cur.mv += mv;
    if (lotFirst && (!cur.first || lotFirst < cur.first)) cur.first = lotFirst;
    byKey.set(key, cur);
  }

  const out: DeadMoneyRow[] = [];
  for (const [key, g] of byKey) {
    if (!g.first || g.cost <= 0) continue;
    const months = monthsBetween(g.first, args.asOf);
    if (months < 8) continue;
    const simple = (g.mv - g.cost) / g.cost;
    if (Math.abs(simple) >= 0.08) continue;
    const muted = g.thesis === "intact";
    const sketch = futureValueAnnuity(monthlyDeployGbp(), Math.round(months), 0.07);
    out.push({
      key,
      stock: g.stock,
      monthsHeld: months,
      simpleReturn: simple,
      muted,
      signal: muted
        ? "Thesis intact — not treated as dead money"
        : `Flat for ${Math.round(months)} months`,
      tone: muted ? "neutral" : "warn",
      why: muted
        ? `${g.stock} has been roughly flat, but you marked the thesis intact, so this stays quiet.`
        : `${g.stock} has barely moved versus cost. Putting £${Math.round(monthlyDeployGbp()).toLocaleString("en-GB")} a month on a 7% path for that stretch would be about £${Math.round(sketch).toLocaleString("en-GB")} — a sketch, not a forecast.`,
    });
  }
  return out.sort((a, b) => b.monthsHeld - a.monthsHeld).slice(0, 5);
}
