/**
 * The weekly-chart read for each coin on the Crypto page. Same daily bars
 * (`/api/tape`) and the same `longCandleRead` as the coin's holding page, so
 * the two never disagree.
 */

import { useEffect, useMemo, useState } from "react";
import { finishedBars, longCandleRead, type LongCandleRead } from "@investment-tracker/engine";
import type { CryptoPosition } from "@investment-tracker/core";
import { loadTapeBatch } from "@/features/markets/lib/tapeStore";
import { cryptoChartSymbol } from "@/features/crypto/lib/cryptoPrices";

type CoinReads = {
  /** Chart symbol (BTC-GBP) → read, or null when history is too short or missing. */
  reads: Map<string, LongCandleRead | null>;
  loading: boolean;
};

export function useCoinReads(positions: CryptoPosition[], isDemo: boolean): CoinReads {
  const key = useMemo(
    () =>
      [
        ...new Set(
          positions
            .filter((p) => p.quantity > 0 && p.asset?.trim())
            .map((p) => cryptoChartSymbol(p.asset).toUpperCase()),
        ),
      ]
        .sort()
        .join(","),
    [positions],
  );
  const [state, setState] = useState<CoinReads>({ reads: new Map(), loading: key !== "" });

  useEffect(() => {
    const symbols = key ? key.split(",") : [];
    if (symbols.length === 0) {
      setState({ reads: new Map(), loading: false });
      return;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    void loadTapeBatch(symbols, { demo: isDemo })
      .catch(() => ({}) as Awaited<ReturnType<typeof loadTapeBatch>>)
      .then((batch) => {
        if (cancelled) return;
        const reads = new Map<string, LongCandleRead | null>();
        for (const s of symbols) {
          const bars = batch[s]?.bars;
          reads.set(s, bars?.length ? longCandleRead(finishedBars(s, bars)) : null);
        }
        setState({ reads, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [key, isDemo]);

  return state;
}

/** Plain direction over the last eight weeks: the "is it growing" answer. */
export function coinDirection(read: LongCandleRead): "Rising" | "Falling" | "Flat" | null {
  const r = read.eightWeekReturn;
  if (r == null) return null;
  if (r >= 0.03) return "Rising";
  if (r <= -0.03) return "Falling";
  return "Flat";
}
