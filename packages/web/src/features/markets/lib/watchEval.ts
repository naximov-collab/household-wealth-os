/**
 * Map a Scout snapshot (+ optional earnings day) onto watch-eval input.
 */

import type {
  ScoutSnapshot,
  WatchCondition,
  WatchEvalInput,
} from "@investment-tracker/engine";

export function watchInputFromSnap(
  symbol: string,
  snap: ScoutSnapshot | undefined,
  conditions: WatchCondition[],
  extras?: { earningsDaysUntil?: number | null },
): WatchEvalInput {
  const eventDays =
    snap?.eventKind === "earnings" || snap?.eventLabel?.toLowerCase().includes("earn")
      ? (snap.eventDaysUntil ?? null)
      : null;
  return {
    symbol,
    rsi: snap?.rsi ?? null,
    drawdownFromHigh: snap?.drawdownFromHigh ?? null,
    price: snap?.lastClose ?? null,
    earningsDaysUntil: extras?.earningsDaysUntil ?? eventDays ?? snap?.eventDaysUntil ?? null,
    fundValScore: snap?.fundValScore ?? null,
    conditions,
  };
}
