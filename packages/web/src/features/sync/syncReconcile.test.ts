import { describe, expect, it } from "vitest";
import { mergeBagValue } from "./syncKeys";
import {
  applyRemoteBags,
  bagsFingerprint,
  canSkipUnchanged,
  localNeedsRemoteBags,
  readSyncCursor,
} from "./syncReconcile";

function insights(
  updatedAt: string,
  watchlist: { id: string; symbol: string }[],
) {
  return JSON.stringify({
    version: 1,
    updatedAt,
    notes: [],
    watchlist: watchlist.map((w) => ({
      ...w,
      label: w.symbol,
      notedAt: "2026-09-07",
      updatedAt,
    })),
    dismissals: [],
  });
}

describe("localNeedsRemoteBags — empty local must not hide cloud watches", () => {
  it("is true when local insights are a newer empty bag and remote has watches", () => {
    const remote = {
      "wealth-os-market-insights-v1": insights("2026-09-07T10:00:00.000Z", [
        { id: "wl-scott", symbol: "SSD" },
      ]),
    };
    const local = {
      "wealth-os-market-insights-v1": insights("2026-09-08T08:00:00.000Z", []),
    };
    expect(localNeedsRemoteBags(remote, local)).toBe(true);
    const merged = JSON.parse(
      mergeBagValue(
        "wealth-os-market-insights-v1",
        remote["wealth-os-market-insights-v1"]!,
        local["wealth-os-market-insights-v1"],
      ),
    ) as { watchlist: { id: string }[] };
    expect(merged.watchlist.map((w) => w.id)).toEqual(["wl-scott"]);
  });

  it("is true when the insights key is missing locally", () => {
    const remote = {
      "wealth-os-market-insights-v1": insights("2026-09-07T10:00:00.000Z", [
        { id: "wl-1", symbol: "VWRL.L" },
      ]),
    };
    expect(localNeedsRemoteBags(remote, {})).toBe(true);
  });

  it("is false when local already has the union", () => {
    const bag = insights("2026-09-07T10:00:00.000Z", [
      { id: "wl-1", symbol: "VWRL.L" },
    ]);
    expect(
      localNeedsRemoteBags(
        { "wealth-os-market-insights-v1": bag },
        { "wealth-os-market-insights-v1": bag },
      ),
    ).toBe(false);
  });
});

describe("canSkipUnchanged", () => {
  it("does not skip when the cursor has no fingerprint (old clients)", () => {
    expect(
      canSkipUnchanged({
        remoteUpdatedAt: "2026-09-08T08:00:00.000Z",
        cursor: { lastSeenDiskUpdatedAt: "2026-09-08T08:00:00.000Z" },
        localFingerprint: "x",
        pendingPush: false,
      }),
    ).toBe(false);
  });

  it("does not skip when local bags drifted from the last applied fingerprint", () => {
    expect(
      canSkipUnchanged({
        remoteUpdatedAt: "2026-09-08T08:00:00.000Z",
        cursor: {
          lastSeenDiskUpdatedAt: "2026-09-08T08:00:00.000Z",
          fingerprint: "cloud-union",
        },
        localFingerprint: "empty-insights",
        pendingPush: false,
      }),
    ).toBe(false);
  });

  it("skips only when cursor, fingerprint and no pending push agree", () => {
    const fp = bagsFingerprint({
      "wealth-os-market-insights-v1": insights("t", [{ id: "a", symbol: "A" }]),
    });
    expect(
      canSkipUnchanged({
        remoteUpdatedAt: "2026-09-08T08:00:00.000Z",
        cursor: {
          lastSeenDiskUpdatedAt: "2026-09-08T08:00:00.000Z",
          fingerprint: fp,
        },
        localFingerprint: fp,
        pendingPush: false,
      }),
    ).toBe(true);
  });
});

describe("applyRemoteBags", () => {
  it("writes the merged watchlist and notifies via changed keys", () => {
    const map = new Map<string, string>();
    map.set(
      "wealth-os-market-insights-v1",
      insights("2026-09-08T09:00:00.000Z", []),
    );
    const io = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
    const remote = insights("2026-09-07T10:00:00.000Z", [
      { id: "wl-scott", symbol: "SSD" },
    ]);
    const { applied, changedKeys } = applyRemoteBags(
      { "wealth-os-market-insights-v1": remote },
      io,
    );
    expect(applied).toBe(1);
    expect(changedKeys).toEqual(["wealth-os-market-insights-v1"]);
    const stored = JSON.parse(map.get("wealth-os-market-insights-v1")!) as {
      watchlist: { id: string }[];
    };
    expect(stored.watchlist.map((w) => w.id)).toEqual(["wl-scott"]);
  });
});

describe("readSyncCursor", () => {
  it("reads lastSeen and optional fingerprint", () => {
    expect(readSyncCursor(null)).toEqual({ lastSeenDiskUpdatedAt: null });
    expect(
      readSyncCursor(
        JSON.stringify({
          lastSeenDiskUpdatedAt: "t",
          fingerprint: "fp",
        }),
      ),
    ).toEqual({ lastSeenDiskUpdatedAt: "t", fingerprint: "fp" });
  });
});
