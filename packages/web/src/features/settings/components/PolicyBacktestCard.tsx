import { useEffect, useState } from "react";
import {
  backtestRsiSwing,
  type SwingBacktestResult,
} from "@investment-tracker/engine";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";
import {
  buildDemoTape,
  loadTapeBatch,
} from "@/features/markets/lib/tapeStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { Card, CardHeader, Chip, InfoTip } from "@/shared/ui";

/** Desktop-first RSI swing backtest card for Investment policy. */
export function PolicyBacktestCard() {
  const { isDemo } = useAppMode();
  const policy = loadMarketPolicy();
  const symbols =
    policy.convictionSymbols.length > 0
      ? policy.convictionSymbols
      : ["TSLA"];
  const [rows, setRows] = useState<SwingBacktestResult[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const wanted = symbols.slice(0, 4);
      const batch = await loadTapeBatch(wanted, { demo: isDemo });
      if (cancelled) return;
      const next: SwingBacktestResult[] = [];
      for (const sym of wanted) {
        const series = batch[sym] ?? buildDemoTape(sym);
        next.push(
          backtestRsiSwing({
            symbol: sym,
            bars: series.bars,
            sellRsi: 70,
            buyRsi: 35,
            slicePct: policy.swingSlicePct,
            startShares: 100,
          }),
        );
      }
      setRows(next);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [symbols.join(","), policy.swingSlicePct, isDemo]);

  return (
    <Card className="max-w-xl space-y-3">
      <CardHeader
        title="Rule backtest (RSI swing)"
        meta="Educational replay on daily prices — not a promise of future results"
        info={<InfoTip term="tape" />}
      />
      <p className="text-xs text-[var(--color-muted)]">
        Default sell RSI ≥ 70 / buy ≤ 35 on a{" "}
        {Math.round(policy.swingSlicePct * 100)}% slice of each conviction name.
        Share count is the scorecard. Over-fitting caveat: past prices are not a
        forecast.
      </p>
      {loading ? (
        <p className="text-sm text-[var(--color-muted)]">Running backtest…</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li
              key={r.symbol}
              className="rounded-[var(--radius-md)] border border-[var(--color-line)] p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{r.symbol}</span>
                <Chip tone={r.shareDelta >= 0 ? "positive" : "warn"}>
                  {r.shareDelta >= 0 ? "+" : ""}
                  {r.shareDelta.toFixed(1)} sh
                </Chip>
                <Chip tone="neutral">{r.roundTrips} round trips</Chip>
                <Chip tone="accent">
                  Hit{" "}
                  {r.hitRate == null
                    ? "—"
                    : `${Math.round(r.hitRate * 100)}%`}
                </Chip>
              </div>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                {r.fromDay ?? "—"} → {r.toDay ?? "—"} · {r.trades.length} trades
                · end {r.endShares.toFixed(1)} of {r.startShares} start
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
