/**
 * Benchmark presets for markets performance comparison.
 * Offline: constant annual growth with same external cash as portfolio.
 * Optional: Yahoo historical prices when network allows.
 */

import type { Cashflow, EquityPoint, IsoDate } from "@investment-tracker/engine";
import {
  buildBenchmarkCurve,
  constantGrowthPriceFn,
  priceLookupFromSeries,
  timeWeightedReturn,
  xirr,
} from "@investment-tracker/engine";
import { apiBase } from "@/shared/apiBase";
import { loadLongHistory, totalReturnSeries } from "@/features/markets/lib/longHistory";

export type BenchmarkId =
  | "cash0"
  | "inflation2"
  | "equity7"
  | "equity10"
  | "vwrl"
  | "vuag";

export interface BenchmarkPreset {
  id: BenchmarkId;
  label: string;
  /** Short chip label */
  short: string;
  kind: "constant" | "yahoo";
  /** Constant annual rate when kind=constant */
  annualRate?: number;
  /** Yahoo symbol when kind=yahoo */
  yahooSymbol?: string;
  note: string;
}

export const BENCHMARK_PRESETS: BenchmarkPreset[] = [
  {
    id: "cash0",
    label: "Cash (0%)",
    short: "Cash",
    kind: "constant",
    annualRate: 0,
    note: "The same money left as cash. Shows what investing at all added.",
  },
  {
    id: "inflation2",
    label: "Inflation ~2%",
    short: "Inflation 2%",
    kind: "constant",
    annualRate: 0.02,
    note: "A rough 2% a year stand-in for UK inflation, not the official series.",
  },
  {
    id: "equity7",
    label: "Global shares ~7%",
    short: "Shares 7%",
    kind: "constant",
    annualRate: 0.07,
    note: "A steady 7% a year, roughly the long-run return on global shares.",
  },
  {
    id: "equity10",
    label: "Shares ~10%",
    short: "Shares 10%",
    kind: "constant",
    annualRate: 0.1,
    note: "A steady 10% a year — an ambitious path to test against.",
  },
  {
    id: "vwrl",
    label: "FTSE All-World (VWRL)",
    short: "VWRL",
    kind: "yahoo",
    yahooSymbol: "VWRL.L",
    note: "The real price history of a global tracker (VWRL).",
  },
  {
    id: "vuag",
    label: "S&P 500 (VUAG)",
    short: "VUAG",
    kind: "yahoo",
    yahooSymbol: "VUAG.L",
    note: "The real price history of an S&P 500 tracker (VUAG).",
  },
];

export interface BenchmarkComparison {
  preset: BenchmarkPreset;
  curve: EquityPoint[];
  twrAnnual: number | null;
  twrTotal: number | null;
  xirrAnnual: number | null;
  /** Portfolio TWR annual − benchmark TWR annual (when both present) */
  twrAlphaAnnual: number | null;
  source: "constant" | "yahoo" | "yahoo_fallback";
  /** Dividends reinvested, priced from the first trade on (the ten-year weekly history). */
  totalReturn?: boolean;
  error?: string;
}

function externalOnly(cashflows: Cashflow[]): Cashflow[] {
  return cashflows.filter((c) => c.label !== "Terminal market value");
}

function xirrForBenchmark(
  external: Cashflow[],
  terminal: { date: IsoDate; amount: number },
): number | null {
  return xirr([
    ...external,
    {
      date: terminal.date,
      amount: terminal.amount,
      label: "Terminal market value",
    },
  ]);
}

function compareToConstantBenchmark(args: {
  preset: BenchmarkPreset;
  cashflows: Cashflow[];
  asOf: IsoDate;
  portfolioTwrAnnual: number | null;
}): BenchmarkComparison {
  const external = externalOnly(args.cashflows);
  const start =
    external.map((c) => c.date).sort()[0] ?? args.asOf;
  const rate = args.preset.annualRate ?? 0;
  const priceOn = constantGrowthPriceFn(start, rate);
  const curve = buildBenchmarkCurve(external, {
    asOf: args.asOf,
    priceOn,
  });
  const twr = timeWeightedReturn(curve);
  const terminalMv = curve[curve.length - 1]?.marketValue ?? 0;
  const xirrAnnual = xirrForBenchmark(external, {
    date: args.asOf,
    amount: terminalMv,
  });
  return {
    preset: args.preset,
    curve,
    twrAnnual: twr.annualized,
    twrTotal: twr.totalReturn,
    xirrAnnual,
    twrAlphaAnnual:
      args.portfolioTwrAnnual != null && twr.annualized != null
        ? args.portfolioTwrAnnual - twr.annualized
        : null,
    source: "constant",
  };
}

async function fetchYahooDailySeries(
  symbol: string,
  period1: number,
  period2: number,
): Promise<Array<{ date: IsoDate; price: number }>> {
  // Production: Worker daily history (same-origin, Access cookie). Dev: Vite
  // Yahoo proxy. Never hit Yahoo from the browser on the live site (CSP).
  const startDay = new Date(period1 * 1000).toISOString().slice(0, 10);
  const endDay = new Date(period2 * 1000).toISOString().slice(0, 10);
  const spanDays = Math.max(0, (period2 - period1) / 86400);
  const range = spanDays > 800 ? "5y" : spanDays > 400 ? "2y" : "1y";

  const attempts: Array<() => Promise<Array<{ date: IsoDate; price: number }>>> =
    [];

  if (!import.meta.env.DEV) {
    attempts.push(async () => {
      const res = await fetch(
        `${apiBase()}/api/tape?symbols=${encodeURIComponent(symbol)}&since=${startDay}`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`tape HTTP ${res.status}`);
      const data = (await res.json()) as {
        symbols?: Record<
          string,
          { bars?: Array<[string, number, number, number, number, number]> }
        >;
      };
      const bars = data.symbols?.[symbol]?.bars ?? [];
      const out: Array<{ date: IsoDate; price: number }> = [];
      for (const row of bars) {
        const day = row[0];
        const close = row[4];
        if (day < startDay || day > endDay) continue;
        if (!Number.isFinite(close) || close <= 0) continue;
        out.push({ date: day, price: close });
      }
      if (out.length === 0) throw new Error("tape empty");
      return out;
    });
    attempts.push(async () => {
      const res = await fetch(
        `${apiBase()}/api/history?symbol=${encodeURIComponent(symbol)}&range=${range}&interval=1d`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`history HTTP ${res.status}`);
      const data = (await res.json()) as {
        points?: Array<[number, number]>;
        gmtoffset?: number;
      };
      const points = data.points ?? [];
      const offset = data.gmtoffset ?? 0;
      const out: Array<{ date: IsoDate; price: number }> = [];
      for (const [t, close] of points) {
        if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) continue;
        const local = new Date((t + offset) * 1000);
        const d = `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`;
        if (d < startDay || d > endDay) continue;
        out.push({ date: d, price: close });
      }
      if (out.length === 0) throw new Error("history empty");
      return out;
    });
  } else {
    const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&events=history`;
    attempts.push(async () => {
      const res = await fetch(`/yahoo${path}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ close?: Array<number | null> }> };
          }>;
        };
      };
      const result = data.chart?.result?.[0];
      const ts = result?.timestamp ?? [];
      const close = result?.indicators?.quote?.[0]?.close ?? [];
      const out: Array<{ date: IsoDate; price: number }> = [];
      for (let i = 0; i < ts.length; i++) {
        const c = close[i];
        if (c == null || !Number.isFinite(c) || c <= 0) continue;
        const d = new Date(ts[i] * 1000).toISOString().slice(0, 10);
        out.push({ date: d, price: c });
      }
      if (out.length === 0) throw new Error("empty series");
      return out;
    });
  }

  let lastErr = "no response";
  for (const run of attempts) {
    try {
      return await run();
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastErr);
}

export async function compareToBenchmark(args: {
  presetId: BenchmarkId;
  cashflows: Cashflow[];
  asOf: IsoDate;
  portfolioTwrAnnual: number | null;
}): Promise<BenchmarkComparison> {
  const preset =
    BENCHMARK_PRESETS.find((p) => p.id === args.presetId) ??
    BENCHMARK_PRESETS[0];
  const external = externalOnly(args.cashflows);

  if (preset.kind === "constant") {
    return compareToConstantBenchmark({
      preset,
      cashflows: args.cashflows,
      asOf: args.asOf,
      portfolioTwrAnnual: args.portfolioTwrAnnual,
    });
  }

  const dates = external.map((c) => c.date).sort();
  const start = dates[0] ?? args.asOf;
  const period1 = Math.floor(Date.parse(start + "T00:00:00Z") / 1000) - 86400 * 7;
  const period2 = Math.floor(Date.parse(args.asOf + "T00:00:00Z") / 1000) + 86400;

  try {
    const symbol = preset.yahooSymbol ?? "VWRL.L";
    // Total return from the first trade: ten years of weekly closes with dividends
    // reinvested. The daily path covers only five years and leaves dividends out,
    // and a date before its first price used that first price.
    const long = (await loadLongHistory([symbol]))[symbol];
    const totalReturn = long != null && long.bars.length > 0 && long.bars[0]![0] <= start;
    const series = totalReturn ? totalReturnSeries(long) : await fetchYahooDailySeries(symbol, period1, period2);
    const priceOn = priceLookupFromSeries(series);
    const curve = buildBenchmarkCurve(external, {
      asOf: args.asOf,
      priceOn,
    });
    const twr = timeWeightedReturn(curve);
    const terminalMv = curve[curve.length - 1]?.marketValue ?? 0;
    return {
      preset,
      curve,
      twrAnnual: twr.annualized,
      twrTotal: twr.totalReturn,
      xirrAnnual: xirrForBenchmark(external, {
        date: args.asOf,
        amount: terminalMv,
      }),
      twrAlphaAnnual:
        args.portfolioTwrAnnual != null && twr.annualized != null
          ? args.portfolioTwrAnnual - twr.annualized
          : null,
      source: "yahoo",
      totalReturn,
    };
  } catch (e) {
    const fallbackRate = preset.id === "vuag" ? 0.1 : 0.07;
    const pct = Math.round(fallbackRate * 100);
    const ticker = (preset.yahooSymbol ?? "VWRL.L").replace(/\.L$/, "");
    const note = `${preset.note} Its history did not load this time, so the ${pct}% path is shown for ${ticker}.`;
    const fallback: BenchmarkPreset = {
      ...preset,
      kind: "constant",
      annualRate: fallbackRate,
      note,
    };
    const base = compareToConstantBenchmark({
      preset: fallback,
      cashflows: args.cashflows,
      asOf: args.asOf,
      portfolioTwrAnnual: args.portfolioTwrAnnual,
    });
    return {
      ...base,
      source: "yahoo_fallback",
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
