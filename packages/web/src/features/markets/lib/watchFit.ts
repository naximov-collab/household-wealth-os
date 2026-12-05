/**
 * Watchlist Fit helpers — same 0–100 as the Scout shortlist.
 * Cues only; never add or remove a watch.
 */

import type { ScoutLensId } from "@investment-tracker/engine";

/** Drop from Fit-when-added that warrants a keep-or-remove prompt. */
export const FIT_FADE_DROP = 20;
/** Rise vs yesterday’s shortlist Fit that warrants a “Fit jumped” cue. */
export const FIT_JUMP = 15;

export const DEFAULT_SCOUT_LENSES: ScoutLensId[] = [
  "quality-growth",
  "fallen-angel",
];

const LENS_IDS: ReadonlySet<string> = new Set([
  "quality-growth",
  "fallen-angel",
  "momentum",
  "coverage-gap",
  "thematic",
  "smart-money",
  "insider",
  "event",
  "technical",
]);

export function isScoutLensId(value: string): value is ScoutLensId {
  return LENS_IDS.has(value);
}

function lensKey(lenses: ScoutLensId[]): string {
  return [...lenses].sort().join(",");
}

export function scoutBoardKey(
  lenses: ScoutLensId[],
  universeSet: string,
): string {
  return `${universeSet || "all"}::${lensKey(lenses)}`;
}

export function newShortlistCueId(symbol: string, asOf: string): string {
  return `scout-new:${symbol.trim().toUpperCase()}:${asOf}`;
}

export function fadeKeepId(watchId: string): string {
  return `scout-fade:${watchId}`;
}

export type ShortlistMemory = {
  boardKey: string;
  currentAsOf: string;
  currentScores: Record<string, number>;
  previousAsOf: string | null;
  previousScores: Record<string, number>;
};

export type NewShortlistCue = {
  symbol: string;
  name: string;
  fitNow: number;
  reason: "new" | "jumped";
  fitWas?: number;
};

export type FadePrompt = {
  watchId: string;
  symbol: string;
  fitWhenAdded: number;
  fitNow: number;
};

export function scoresFromShortlist(
  shortlist: Array<{ symbol: string; fitScore: number }>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of shortlist) {
    out[row.symbol.trim().toUpperCase()] = row.fitScore;
  }
  return out;
}

export function memoryEqual(
  a: ShortlistMemory | null,
  b: ShortlistMemory | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.boardKey === b.boardKey &&
    a.currentAsOf === b.currentAsOf &&
    a.previousAsOf === b.previousAsOf &&
    scoreMapEqual(a.currentScores, b.currentScores) &&
    scoreMapEqual(a.previousScores, b.previousScores)
  );
}

function scoreMapEqual(
  a: Record<string, number>,
  b: Record<string, number>,
): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

/**
 * Advance the last-seen shortlist snapshot. First look and board-key
 * changes copy today into both slots so nothing looks “new”.
 */
export function rollShortlistMemory(
  prev: ShortlistMemory | null,
  args: {
    asOf: string;
    boardKey: string;
    scores: Record<string, number>;
  },
): { memory: ShortlistMemory; baseline: Record<string, number> } {
  const { asOf, boardKey, scores } = args;
  if (!prev || prev.boardKey !== boardKey) {
    return {
      memory: {
        boardKey,
        currentAsOf: asOf,
        currentScores: scores,
        previousAsOf: asOf,
        previousScores: scores,
      },
      baseline: scores,
    };
  }
  if (prev.currentAsOf !== asOf) {
    return {
      memory: {
        boardKey,
        currentAsOf: asOf,
        currentScores: scores,
        previousAsOf: prev.currentAsOf,
        previousScores: prev.currentScores,
      },
      baseline: prev.currentScores,
    };
  }
  return {
    memory: {
      ...prev,
      currentScores: scores,
    },
    baseline: prev.previousScores,
  };
}

/** Overlay session day or publish ISO — never a client clock. */
export function scoutTapePublishId(
  sessionDay?: string | null,
  tapeAsOf?: string | null,
): string | null {
  const session = sessionDay?.trim();
  if (session) return session;
  const asOf = tapeAsOf?.trim();
  return asOf ? asOf : null;
}

/** Names newly on the shortlist, or whose Fit jumped a lot. Never mutates watches. */
export function detectNewShortlistCues(args: {
  shortlist: Array<{ symbol: string; name: string; fitScore: number }>;
  watchedSymbols: Iterable<string>;
  baseline: Record<string, number>;
  dismissedIds: Iterable<string>;
  asOf: string;
  /** Last night’s overlay stamp. Empty = first paint / no publish. */
  publishedAsOf?: string | null;
  /** Previously seen overlay stamp. Same as published = first look. */
  previousAsOf?: string | null;
}): NewShortlistCue[] {
  const published = args.publishedAsOf ?? null;
  const previous = args.previousAsOf ?? null;
  if (!published || !previous || previous === published) return [];
  const watched = new Set(
    [...args.watchedSymbols].map((s) => s.trim().toUpperCase()).filter(Boolean),
  );
  const dismissed = new Set(args.dismissedIds);
  const out: NewShortlistCue[] = [];
  for (const row of args.shortlist) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!symbol || watched.has(symbol)) continue;
    if (dismissed.has(newShortlistCueId(symbol, args.asOf))) continue;
    const was = args.baseline[symbol];
    if (was == null) {
      out.push({
        symbol,
        name: row.name,
        fitNow: row.fitScore,
        reason: "new",
      });
      continue;
    }
    if (row.fitScore - was >= FIT_JUMP) {
      out.push({
        symbol,
        name: row.name,
        fitNow: row.fitScore,
        reason: "jumped",
        fitWas: was,
      });
    }
  }
  return out;
}

/** Fit faded a lot and checks are still waiting. Never deletes the watch. */
export function detectFadePrompts(args: {
  rows: Array<{
    watchId: string;
    symbol: string;
    fitWhenAdded?: number;
    fitNow: number | null;
    checksWaiting: boolean;
  }>;
  dismissedIds: Iterable<string>;
}): FadePrompt[] {
  const dismissed = new Set(args.dismissedIds);
  const out: FadePrompt[] = [];
  for (const row of args.rows) {
    if (!row.checksWaiting) continue;
    if (row.fitNow == null || row.fitWhenAdded == null) continue;
    if (row.fitWhenAdded - row.fitNow < FIT_FADE_DROP) continue;
    if (dismissed.has(fadeKeepId(row.watchId))) continue;
    out.push({
      watchId: row.watchId,
      symbol: row.symbol,
      fitWhenAdded: row.fitWhenAdded,
      fitNow: row.fitNow,
    });
  }
  return out;
}
