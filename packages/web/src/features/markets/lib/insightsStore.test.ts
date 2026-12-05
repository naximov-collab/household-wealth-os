import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MARKET_INSIGHTS_KEY,
  loadLiveInsights,
  readInsightsFile,
  removeWatchItem,
  saveLiveInsights,
  subscribeLiveInsights,
  upsertDismissal,
  upsertWatchItem,
} from "./insightsStore";

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("insights Live bag", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", fakeStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a Scout watch after save + reload", () => {
    const empty = loadLiveInsights();
    const next = upsertWatchItem(empty, {
      id: "wl-scott",
      label: "Scott's",
      symbol: "SSD",
      notedAt: "2026-09-07",
      updatedAt: "2026-09-07T12:00:00.000Z",
      why: "Scout pick",
      fitWhenAdded: 82,
    });
    saveLiveInsights(next, { restoredIds: ["wl-scott"] });
    const reloaded = loadLiveInsights();
    expect(reloaded.watchlist).toHaveLength(1);
    expect(reloaded.watchlist[0]?.id).toBe("wl-scott");
    expect(reloaded.watchlist[0]?.symbol).toBe("SSD");
    expect(reloaded.watchlist[0]?.fitWhenAdded).toBe(82);
    const raw = JSON.parse(localStorage.getItem(MARKET_INSIGHTS_KEY)!) as {
      watchlist: unknown[];
      deletedIds: Record<string, string>;
    };
    expect(raw.watchlist).toHaveLength(1);
    expect(raw.deletedIds["wl-scott"]).toBeUndefined();
  });

  it("does not wipe watches when version is missing", () => {
    localStorage.setItem(
      MARKET_INSIGHTS_KEY,
      JSON.stringify({
        updatedAt: "2026-09-07T12:00:00.000Z",
        notes: [],
        watchlist: [
          {
            id: "wl-1",
            label: "Kept",
            symbol: "VWRL.L",
            notedAt: "2026-09-07",
            updatedAt: "2026-09-07T12:00:00.000Z",
          },
        ],
        dismissals: [],
      }),
    );
    expect(loadLiveInsights().watchlist.map((w) => w.id)).toEqual(["wl-1"]);
  });

  it("keeps a Keep dismissal without removing the watch", () => {
    const empty = loadLiveInsights();
    const withWatch = upsertWatchItem(empty, {
      id: "wl-keep",
      label: "Kept",
      symbol: "ITX.MC",
      notedAt: "2026-09-11",
      updatedAt: "2026-09-11T12:00:00.000Z",
      fitWhenAdded: 88,
    });
    const next = upsertDismissal(withWatch, "scout-fade:wl-keep", "keep-despite-fade");
    saveLiveInsights(next);
    const reloaded = loadLiveInsights();
    expect(reloaded.watchlist.map((w) => w.id)).toEqual(["wl-keep"]);
    expect(reloaded.dismissals.map((d) => d.id)).toEqual(["scout-fade:wl-keep"]);
  });

  it("tells other same-tab readers as soon as a watch is removed", () => {
    const start = upsertWatchItem(loadLiveInsights(), {
      id: "wl-drop",
      label: "Drop me",
      symbol: "ASML",
      notedAt: "2026-09-24",
      updatedAt: "2026-09-24T12:00:00.000Z",
    });
    saveLiveInsights(start, { restoredIds: ["wl-drop"] });
    const seen: string[][] = [];
    const off = subscribeLiveInsights(() => {
      seen.push(loadLiveInsights().watchlist.map((w) => w.id));
    });
    saveLiveInsights(removeWatchItem(loadLiveInsights(), "wl-drop"), {
      removedIds: ["wl-drop"],
    });
    off();
    expect(seen).toEqual([[]]);
  });
});

describe("readInsightsFile", () => {
  it("returns null only when there are no lists and version is wrong", () => {
    expect(readInsightsFile({ version: 9, total: 1 })).toBeNull();
    expect(
      readInsightsFile({
        watchlist: [{ id: "a", label: "A", symbol: "A", notedAt: "d", updatedAt: "d" }],
      })?.watchlist[0]?.id,
    ).toBe("a");
  });
});
