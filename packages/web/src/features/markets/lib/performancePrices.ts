/**
 * Prices behind Performance: every share ever traded (open and closed), its
 * ticker, the daily tape for open holdings, and ten years of weekly history
 * in front of it. Without the long history, dates before the five-year tape
 * and every closed position were valued at today's price or the trade price.
 */

import { useEffect, useMemo, useState } from "react";
import { buildEvents, type DailyBar } from "@investment-tracker/engine";
import type { TickerMeta } from "@investment-tracker/shared";
import { resolveHoldingTickerMeta, type HoldingOverride } from "@/features/markets/lib/holdingOverrides";
import { joinHistory, loadLongHistory, type LongHistory } from "@/features/markets/lib/longHistory";
import { collectOwnerTransactions } from "@/features/markets/lib/marketsPerformance";
import { holdingKey, isOpenHolding, type PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";
import { loadTapeBatch } from "@/features/markets/lib/tapeStore";

/** Stock name → ticker metadata for every share in the holdings or the trade history. */
function tradedStockMeta(
  snapshot: PortfolioSnapshot | null,
  getHoldingOverride: (key: string) => HoldingOverride | undefined,
  tradedStocks: readonly string[],
): Record<string, TickerMeta | null> {
  const out: Record<string, TickerMeta | null> = {};
  for (const h of snapshot?.holdings.filter(isOpenHolding) ?? []) {
    out[h.stock] = resolveHoldingTickerMeta(h.stock, getHoldingOverride(holdingKey(h.owner, h.account, h.stock)));
  }
  for (const stock of tradedStocks) {
    if (!(stock in out)) out[stock] = resolveHoldingTickerMeta(stock, null);
  }
  return out;
}

/** The index fund each market is measured against (as the scanner and backtests do). */
export const MARKET_FUNDS = ["SPY", "ISF.L", "EXSA.DE"] as const;

/** The market fund a ticker is measured against. */
export function marketFundFor(ticker: string): (typeof MARKET_FUNDS)[number] {
  const s = ticker.toUpperCase();
  if (s.endsWith(".L")) return "ISF.L";
  if (/\.[A-Z]{1,3}$/.test(s)) return "EXSA.DE";
  return "SPY";
}

export function usePerformancePrices(args: {
  snapshot: PortfolioSnapshot | null;
  getHoldingOverride: (key: string) => HoldingOverride | undefined;
  isDemo: boolean;
}): {
  stockToMeta: Record<string, TickerMeta | null>;
  tapeBySymbol: Record<string, DailyBar[]>;
  longHistory: Record<string, LongHistory>;
} {
  const { snapshot, getHoldingOverride, isDemo } = args;
  const tradedStocks = useMemo(() => {
    if (!snapshot) return [];
    const stocks = new Set<string>();
    for (const e of buildEvents(collectOwnerTransactions("ALL"))) {
      if (e.kind === "BUY" || e.kind === "SELL") stocks.add(e.stock);
    }
    return [...stocks];
  }, [snapshot]);
  const stockToMeta = useMemo(
    () => tradedStockMeta(snapshot, getHoldingOverride, tradedStocks),
    [snapshot, getHoldingOverride, tradedStocks],
  );
  const [daily, setDaily] = useState<Record<string, DailyBar[]>>({});
  const [longHistory, setLongHistory] = useState<Record<string, LongHistory>>({});

  useEffect(() => {
    if (!snapshot) return;
    const openTickers = [
      ...new Set(
        snapshot.holdings
          .filter(isOpenHolding)
          .map((h) => stockToMeta[h.stock]?.ticker)
          .filter((s): s is string => Boolean(s)),
      ),
    ].slice(0, 40);
    // Every traded ticker, plus each market's index fund for "against the market".
    const allTickers = [
      ...new Set([...Object.values(stockToMeta).map((m) => m?.ticker).filter((s): s is string => Boolean(s)), ...MARKET_FUNDS]),
    ];
    let cancelled = false;
    // The sample household keeps its own price fixtures; only the trade look-back uses real history there.
    if (!isDemo && openTickers.length > 0) {
      void loadTapeBatch(openTickers, { demo: false }).then((batch) => {
        if (cancelled) return;
        const bars: Record<string, DailyBar[]> = {};
        for (const [sym, series] of Object.entries(batch)) bars[sym] = series.bars;
        setDaily(bars);
      });
    }
    if (allTickers.length > 0) {
      void loadLongHistory(allTickers).then((h) => {
        if (!cancelled) setLongHistory(h);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [isDemo, snapshot, stockToMeta]);

  const tapeBySymbol = useMemo(() => {
    const out: Record<string, DailyBar[]> = {};
    if (isDemo) return out;
    for (const sym of new Set([...Object.keys(daily), ...Object.keys(longHistory)])) {
      const bars = joinHistory(longHistory[sym]?.bars, daily[sym]);
      if (bars.length > 0) out[sym] = bars;
    }
    return out;
  }, [daily, longHistory, isDemo]);

  return { stockToMeta, tapeBySymbol, longHistory };
}
