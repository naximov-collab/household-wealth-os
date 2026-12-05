/**
 * Holding chart — TradingView lightweight-charts with volume, MAs, Bollinger, RSI.
 * Dynamically imported on this route only; falls back to WealthLineChart on failure.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { DailyBar } from "@investment-tracker/engine";
import { buildChartLayers } from "@/features/markets/lib/holdingChartIndicators";
import { formatDate, gbp } from "@/shared/format";
import { FilterBar, FilterPill } from "@/shared/ui";
import { WealthLineChart } from "@/shared/WealthLineChart";

type RangeKey = "1M" | "3M" | "1Y" | "5Y";

type OverlayKey = "ma20" | "ma50" | "ma200" | "bb" | "vol" | "rsi";

const RANGE_BARS: Record<RangeKey, number> = {
  "1M": 22,
  "3M": 66,
  "1Y": 252,
  "5Y": 1260,
};

const DEFAULT_OVERLAYS: OverlayKey[] = ["ma20", "ma50", "ma200", "bb", "vol", "rsi"];

function sliceBars(bars: DailyBar[], range: RangeKey): DailyBar[] {
  const n = RANGE_BARS[range];
  return bars.length > n ? bars.slice(-n) : bars;
}

export function HoldingChart({
  bars,
  symbol,
}: {
  bars: DailyBar[];
  symbol: string;
}) {
  const priceHostRef = useRef<HTMLDivElement | null>(null);
  const rsiHostRef = useRef<HTMLDivElement | null>(null);
  const [range, setRange] = useState<RangeKey>("1Y");
  const [overlays, setOverlays] = useState<OverlayKey[]>(DEFAULT_OVERLAYS);
  const [failed, setFailed] = useState(false);
  const shown = sliceBars(bars, range);
  const layers = useMemo(() => buildChartLayers(shown), [shown]);

  function toggleOverlay(key: OverlayKey) {
    setOverlays((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  useEffect(() => {
    if (failed || !priceHostRef.current || shown.length === 0) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      try {
        const lc = await import("lightweight-charts");
        if (disposed || !priceHostRef.current) return;

        const priceChart = lc.createChart(priceHostRef.current, {
          height: overlays.includes("rsi") ? 220 : 240,
          layout: {
            background: { color: "transparent" },
            textColor: "#64748b",
          },
          grid: {
            vertLines: { color: "#e2e8f0" },
            horzLines: { color: "#e2e8f0" },
          },
          rightPriceScale: { borderVisible: false },
          timeScale: { borderVisible: false },
        });

        const candles = priceChart.addSeries(lc.CandlestickSeries, {
          upColor: "#0f766e",
          downColor: "#b91c1c",
          borderVisible: false,
          wickUpColor: "#0f766e",
          wickDownColor: "#b91c1c",
        });
        candles.setData(layers.candles);

        if (overlays.includes("vol")) {
          const vol = priceChart.addSeries(lc.HistogramSeries, {
            priceFormat: { type: "volume" },
            priceScaleId: "vol",
          });
          priceChart.priceScale("vol").applyOptions({
            scaleMargins: { top: 0.82, bottom: 0 },
          });
          vol.setData(layers.volume);
        }

        const addLine = (data: typeof layers.ma50, color: string) => {
          if (data.length === 0) return;
          const s = priceChart.addSeries(lc.LineSeries, {
            color,
            priceLineVisible: false,
            lastValueVisible: false,
          });
          s.setData(data);
        };

        if (overlays.includes("ma20")) addLine(layers.ma20, "#94a3b8");
        if (overlays.includes("ma50")) addLine(layers.ma50, "#2563eb");
        if (overlays.includes("ma200")) addLine(layers.ma200, "#7c3aed");
        if (overlays.includes("bb")) {
          addLine(layers.bbUpper, "#cbd5e1");
          addLine(layers.bbMiddle, "#94a3b8");
          addLine(layers.bbLower, "#cbd5e1");
        }

        let rsiChart: ReturnType<typeof lc.createChart> | null = null;
        if (overlays.includes("rsi") && rsiHostRef.current && layers.rsi.length) {
          rsiChart = lc.createChart(rsiHostRef.current, {
            height: 72,
            layout: {
              background: { color: "transparent" },
              textColor: "#64748b",
            },
            grid: {
              vertLines: { visible: false },
              horzLines: { color: "#e2e8f0" },
            },
            rightPriceScale: {
              borderVisible: false,
              scaleMargins: { top: 0.1, bottom: 0.1 },
            },
            timeScale: { borderVisible: false, visible: false },
          });
          const rsiLine = rsiChart.addSeries(lc.LineSeries, {
            color: "#0f766e",
            priceLineVisible: false,
            lastValueVisible: false,
          });
          rsiLine.setData(layers.rsi);
          rsiChart.priceScale("right").applyOptions({
            autoScale: false,
            scaleMargins: { top: 0.05, bottom: 0.05 },
          });
          rsiChart.timeScale().fitContent();
          priceChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
            if (range && rsiChart) rsiChart.timeScale().setVisibleLogicalRange(range);
          });
        }

        priceChart.timeScale().fitContent();

        cleanup = () => {
          priceChart.remove();
          rsiChart?.remove();
        };
      } catch {
        if (!disposed) setFailed(true);
      }
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [shown, failed, symbol, layers, overlays]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(RANGE_BARS) as RangeKey[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setRange(k)}
            className={`h-10 min-w-10 rounded-[var(--radius-md)] px-3 text-sm ${
              range === k
                ? "bg-[var(--color-ink)] text-[var(--color-canvas)]"
                : "border border-[var(--color-line)] text-[var(--color-ink)]"
            }`}
          >
            {k}
          </button>
        ))}
      </div>
      <FilterBar className="gap-1">
        {(
          [
            ["ma20", "MA 20"],
            ["ma50", "MA 50"],
            ["ma200", "MA 200"],
            ["bb", "Bollinger"],
            ["vol", "Volume"],
            ["rsi", "RSI"],
          ] as const
        ).map(([key, label]) => (
          <FilterPill
            key={key}
            active={overlays.includes(key)}
            onClick={() => toggleOverlay(key)}
          >
            {label}
          </FilterPill>
        ))}
      </FilterBar>
      {failed ? (
        <WealthLineChart
          axis={shown.map((b) => ({
            key: b[0],
            label: formatDate(b[0]),
            hoverLabel: formatDate(b[0]),
          }))}
          series={[
            {
              id: symbol,
              label: symbol,
              kind: "historic",
              values: shown.map((b) => b[4]),
            },
          ]}
          formatValue={(v) => gbp(v, 2)}
          emptyText="Not enough history to draw a curve yet."
          ariaLabel={`${symbol} closes`}
        />
      ) : (
        <>
          <div ref={priceHostRef} className="w-full" />
          {overlays.includes("rsi") ? (
            <div>
              <p className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--color-muted)]">
                RSI (14)
              </p>
              <div ref={rsiHostRef} className="w-full" />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
