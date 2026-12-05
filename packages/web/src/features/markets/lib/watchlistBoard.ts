/**
 * Watchlist board — one list, one decision prompt.
 * Ready and faded are states on a row. Earnings and deploy stay on Today.
 */

import {
  evaluateWatchConditions,
  scoreScoutCandidate,
  type ScoutLensId,
  type ScoutSnapshot,
  type WatchEvalResult,
} from "@investment-tracker/engine";
import type { WatchItem } from "@/features/markets/lib/insightsStore";
import { watchInputFromSnap } from "@/features/markets/lib/watchEval";
import { detectFadePrompts } from "@/features/markets/lib/watchFit";

export type WatchlistDecisionState = "ready" | "faded" | "watching";

export type WatchlistBoardRow = {
  item: WatchItem;
  ev: WatchEvalResult;
  snap: ScoutSnapshot | undefined;
  fitNow: number | null;
  symbol: string;
  state: WatchlistDecisionState;
};

function watchlistDecisionState(args: {
  checksPassed: boolean;
  faded: boolean;
}): WatchlistDecisionState {
  if (args.checksPassed) return "ready";
  if (args.faded) return "faded";
  return "watching";
}

/** Rows that need a decision. Plain watches do not count. */
export function watchlistDecisionCount(
  rows: Array<{ state: WatchlistDecisionState }>,
): number {
  return rows.reduce((n, row) => (row.state === "watching" ? n : n + 1), 0);
}

/**
 * One sentence, or nothing. Ready checks come before a Fit fade.
 * Names are already sorted, so the first ready row is the one to open.
 */
export function watchlistPrompt(
  rows: Array<{ symbol: string; state: WatchlistDecisionState }>,
): string | null {
  const ready = rows.filter((r) => r.state === "ready");
  if (ready.length === 1) return `${ready[0]!.symbol} is ready — open the chart`;
  if (ready.length > 1) {
    return `${ready.length} picks are ready — start with ${ready[0]!.symbol}`;
  }
  const faded = rows.filter((r) => r.state === "faded");
  if (faded.length === 1) {
    return `${faded[0]!.symbol} fell off the current Ideas list`;
  }
  if (faded.length > 1) {
    return `${faded.length} picks fell off the current Ideas list`;
  }
  return null;
}

function sortWatchlistRows<
  T extends {
    state: WatchlistDecisionState;
    fitNow: number | null;
    symbol: string;
  },
>(rows: T[]): T[] {
  const rank: Record<WatchlistDecisionState, number> = {
    ready: 0,
    faded: 1,
    watching: 2,
  };
  return [...rows].sort((a, b) => {
    const byState = rank[a.state] - rank[b.state];
    if (byState !== 0) return byState;
    const af = a.fitNow ?? -1;
    const bf = b.fitNow ?? -1;
    if (af !== bf) return bf - af;
    return a.symbol.localeCompare(b.symbol);
  });
}

export function buildWatchlistBoard(args: {
  watchlist: WatchItem[];
  universe: ScoutSnapshot[];
  lenses: ScoutLensId[];
  dismissedIds: Iterable<string>;
  earningsDaysFor?: (symbol: string) => number | null;
}): WatchlistBoardRow[] {
  const raw = args.watchlist.map((item) => {
    const snap = args.universe.find(
      (u) => u.symbol.toUpperCase() === item.symbol.toUpperCase(),
    );
    const ev = evaluateWatchConditions(
      watchInputFromSnap(item.symbol, snap, item.conditions ?? [], {
        earningsDaysUntil: args.earningsDaysFor?.(item.symbol) ?? null,
      }),
    );
    const scored = snap
      ? scoreScoutCandidate(snap, args.lenses, { requireBuyable: false })
      : null;
    return {
      item,
      ev,
      snap,
      fitNow: scored?.fitScore ?? null,
      symbol: item.symbol,
    };
  });
  const faded = new Set(
    detectFadePrompts({
      rows: raw.map((row) => ({
        watchId: row.item.id,
        symbol: row.symbol,
        fitWhenAdded: row.item.fitWhenAdded,
        fitNow: row.fitNow,
        checksWaiting: !row.ev.ready,
      })),
      dismissedIds: args.dismissedIds,
    }).map((p) => p.watchId),
  );
  return sortWatchlistRows(
    raw.map((row) => ({
      ...row,
      state: watchlistDecisionState({
        checksPassed: row.ev.ready,
        faded: faded.has(row.item.id),
      }),
    })),
  );
}
