import { describe, expect, it } from "vitest";
import {
  scoreScoutCandidate,
  type ScoutSnapshot,
} from "@investment-tracker/engine";
import type { WatchItem } from "@/features/markets/lib/insightsStore";
import {
  buildWatchlistBoard,
  watchlistDecisionCount,
  watchlistPrompt,
} from "@/features/markets/lib/watchlistBoard";

function snap(
  partial: Partial<ScoutSnapshot> & Pick<ScoutSnapshot, "symbol">,
): ScoutSnapshot {
  return {
    name: partial.name ?? partial.symbol,
    tags: [],
    growth: 0.8,
    quality: 0.8,
    drawdownFromHigh: 0.1,
    rsi: 55,
    momentum: 0.4,
    overlapsBookCluster: false,
    fillsCoverageGap: false,
    buyable: true,
    ...partial,
  };
}

function watch(
  partial: Partial<WatchItem> & Pick<WatchItem, "id" | "symbol">,
): WatchItem {
  return {
    label: partial.symbol,
    notedAt: "2026-09-01",
    updatedAt: "2026-09-01T00:00:00.000Z",
    conditions: [{ kind: "rsi-below", value: 40 }],
    ...partial,
  };
}

describe("watchlist board", () => {
  it("counts ready and faded picks, and ignores a plain watch", () => {
    const readySnap = snap({ symbol: "ASML", rsi: 30 });
    const fadedSnap = snap({ symbol: "NVDA", rsi: 70 });
    const quietSnap = snap({ symbol: "AMD", rsi: 70 });
    const fit = (row: ScoutSnapshot) =>
      scoreScoutCandidate(row, ["quality-growth"], { requireBuyable: false })!
        .fitScore;

    const rows = buildWatchlistBoard({
      watchlist: [
        watch({ id: "quiet", symbol: "AMD", fitWhenAdded: fit(quietSnap) }),
        watch({
          id: "fade",
          symbol: "NVDA",
          fitWhenAdded: fit(fadedSnap) + 25,
        }),
        watch({ id: "ready", symbol: "ASML", fitWhenAdded: fit(readySnap) }),
      ],
      universe: [quietSnap, fadedSnap, readySnap],
      lenses: ["quality-growth"],
      dismissedIds: [],
    });

    expect(rows.map((r) => r.symbol)).toEqual(["ASML", "NVDA", "AMD"]);
    expect(rows.map((r) => r.state)).toEqual(["ready", "faded", "watching"]);
    expect(watchlistDecisionCount(rows)).toBe(2);
    expect(watchlistPrompt(rows)).toBe("ASML is ready — open the chart");
    expect(
      watchlistDecisionCount(rows.filter((r) => r.state === "watching")),
    ).toBe(0);
  });

  it("names a fade only when nothing is ready", () => {
    expect(
      watchlistPrompt([
        { symbol: "NVDA", state: "faded" },
        { symbol: "AMD", state: "watching" },
      ]),
    ).toBe("NVDA fell off the current Ideas list");
    expect(
      watchlistPrompt([
        { symbol: "NVDA", state: "faded" },
        { symbol: "AMD", state: "faded" },
      ]),
    ).toBe("2 picks fell off the current Ideas list");
    expect(watchlistPrompt([{ symbol: "AMD", state: "watching" }])).toBeNull();
  });
});
