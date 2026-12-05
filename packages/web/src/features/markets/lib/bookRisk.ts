/**
 * Portfolio risk summary (vol, beta, clusters) from holdings + daily tape.
 */

import {
  annualisedVol,
  beta,
  correlationClusters,
  dailyReturns,
  type CorrCluster,
  type DailyBar,
} from "@investment-tracker/engine";
import { lookupTicker } from "@investment-tracker/shared";
import {
  isOpenHolding,
  type TaggedHolding,
} from "@/features/markets/lib/portfolioTypes";

export type BookRiskSummary = {
  annualisedVol: number | null;
  betaVsBenchmark: number | null;
  benchmarkSymbol: string;
  clusters: CorrCluster[];
  nameCount: number;
};

function closes(bars: DailyBar[]): number[] {
  return bars.map((b) => b[4]);
}

function alignReturns(
  series: Array<{ symbol: string; returns: number[] }>,
): Array<{ symbol: string; returns: number[] }> {
  if (series.length === 0) return [];
  const n = Math.min(...series.map((s) => s.returns.length));
  if (n < 8) return [];
  return series.map((s) => ({
    symbol: s.symbol,
    returns: s.returns.slice(-n),
  }));
}

export function buildBookRiskSummary(args: {
  holdings: TaggedHolding[];
  marketValueOf: (
    owner: string,
    account: string,
    stock: string,
  ) => number | null;
  tapeBySymbol: Record<string, DailyBar[]>;
  benchmarkBars?: DailyBar[];
  benchmarkSymbol?: string;
}): BookRiskSummary {
  const benchSym = args.benchmarkSymbol ?? "VWRL.L";
  const open = args.holdings.filter(isOpenHolding);
  const valueBySym = new Map<string, number>();
  for (const h of open) {
    const ticker = lookupTicker(h.stock)?.ticker ?? null;
    if (!ticker) continue;
    const mv = args.marketValueOf(h.owner, h.account, h.stock);
    const value = mv != null && mv > 0 ? mv : Math.max(0, h.heldCost);
    valueBySym.set(ticker, (valueBySym.get(ticker) ?? 0) + value);
  }
  const total = [...valueBySym.values()].reduce((s, v) => s + v, 0);
  const series: Array<{ symbol: string; returns: number[]; weight: number }> =
    [];
  for (const [symbol, value] of valueBySym) {
    const bars = args.tapeBySymbol[symbol];
    if (!bars || bars.length < 20) continue;
    const r = dailyReturns(closes(bars));
    if (r.length < 8) continue;
    series.push({
      symbol,
      returns: r,
      weight: total > 0 ? value / total : 0,
    });
  }

  const aligned = alignReturns(series);
  const weightBySym = new Map(series.map((s) => [s.symbol, s.weight]));
  let bookVol: number | null = null;
  let bookBeta: number | null = null;

  if (aligned.length > 0) {
    const n = aligned[0]!.returns.length;
    const port: number[] = [];
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (const s of aligned) {
        r += (weightBySym.get(s.symbol) ?? 0) * s.returns[i]!;
      }
      port.push(r);
    }
    bookVol = annualisedVol(port);

    const benchBars = args.benchmarkBars;
    if (benchBars && benchBars.length >= 20) {
      const br = dailyReturns(closes(benchBars));
      const m = Math.min(port.length, br.length);
      if (m >= 8) {
        bookBeta = beta(port.slice(-m), br.slice(-m));
      }
    }
  }

  const clusters = correlationClusters(
    aligned.map((s) => ({ symbol: s.symbol, returns: s.returns })),
    0.7,
  );

  return {
    annualisedVol: bookVol,
    betaVsBenchmark: bookBeta,
    benchmarkSymbol: benchSym,
    clusters,
    nameCount: aligned.length,
  };
}
