/**
 * Map daily tape bars to lightweight-charts series payloads.
 */

import {
  bollingerSeries,
  closesOf,
  rsiSeries,
  smaSeries,
  type DailyBar,
} from "@investment-tracker/engine";

export type ChartTime = `${number}-${number}-${number}`;

export type LinePoint = { time: ChartTime; value: number };

export type ChartLayers = {
  candles: Array<{
    time: ChartTime;
    open: number;
    high: number;
    low: number;
    close: number;
  }>;
  volume: Array<{ time: ChartTime; value: number; color?: string }>;
  ma20: LinePoint[];
  ma50: LinePoint[];
  ma200: LinePoint[];
  bbUpper: LinePoint[];
  bbMiddle: LinePoint[];
  bbLower: LinePoint[];
  rsi: LinePoint[];
};

function asTime(day: string): ChartTime {
  return day as ChartTime;
}

function lineFromSeries(
  bars: DailyBar[],
  values: Array<number | null>,
): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    out.push({ time: asTime(bars[i]![0]), value: v });
  }
  return out;
}

/** Build all overlay series for one visible bar window. */
export function buildChartLayers(bars: DailyBar[]): ChartLayers {
  const closes = closesOf(bars);
  const bb = bollingerSeries(closes, 20, 2);
  const rsi = rsiSeries(closes, 14);
  const candles = bars.map((b) => ({
    time: asTime(b[0]),
    open: b[1],
    high: b[2],
    low: b[3],
    close: b[4],
  }));
  const volume = bars.map((b) => {
    const up = b[4] >= b[1];
    return {
      time: asTime(b[0]),
      value: b[5],
      color: up ? "rgba(15, 118, 110, 0.35)" : "rgba(185, 28, 28, 0.35)",
    };
  });
  return {
    candles,
    volume,
    ma20: lineFromSeries(bars, smaSeries(closes, 20)),
    ma50: lineFromSeries(bars, smaSeries(closes, 50)),
    ma200: lineFromSeries(bars, smaSeries(closes, 200)),
    bbUpper: lineFromSeries(
      bars,
      bb.map((p) => p?.upper ?? null),
    ),
    bbMiddle: lineFromSeries(
      bars,
      bb.map((p) => p?.middle ?? null),
    ),
    bbLower: lineFromSeries(
      bars,
      bb.map((p) => p?.lower ?? null),
    ),
    rsi: lineFromSeries(bars, rsi),
  };
}
