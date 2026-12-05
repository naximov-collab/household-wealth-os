import { describe, expect, it } from "vitest";
import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import {
  closedNamesFromHoldings,
  reentryWatchFromClosed,
  upsertReentryWatches,
} from "./reentryWatch";
import type { InsightsFile } from "./insightsStore";

function holding(stock: string, extra: Partial<TaggedHolding> = {}): TaggedHolding {
  return {
    account: "ISA",
    stock,
    owner: "Alex",
    buysQty: 10,
    sellsQty: 10,
    otherInQty: 0,
    otherOutQty: 0,
    totalCostIn: 1_000,
    totalProceeds: 800,
    corpCashIn: 0,
    corpCashOut: 0,
    realizedPnl: -200,
    heldQty: 0,
    heldCost: 0,
    tradeCount: 2,
    openLots: [],
    warnings: [],
    eventsLog: [],
    ...extra,
  };
}

function emptyFile(): InsightsFile {
  return {
    version: 1,
    updatedAt: "2026-09-04T00:00:00.000Z",
    notes: [],
    watchlist: [],
    dismissals: [],
  };
}

describe("closedNamesFromHoldings", () => {
  it("uses average sell proceeds when events are absent", () => {
    const closed = closedNamesFromHoldings([holding("Tesla Inc")]);
    expect(closed).toHaveLength(1);
    expect(closed[0]!.lastSellPriceGbp).toBe(80);
  });
});

describe("reentryWatchFromClosed", () => {
  it("sets a price-below condition at 95% of the last sell", () => {
    const item = reentryWatchFromClosed({
      key: "tesla",
      stock: "Tesla Inc",
      ticker: "TSLA",
      lastSellDate: "2026-08-01",
      lastSellPriceGbp: 200,
      realizedPnl: 10,
    });
    expect(item?.symbol).toBe("TSLA");
    expect(item?.exitRef?.lastSellPriceGbp).toBe(200);
    expect(item?.conditions).toEqual([{ kind: "price-below", value: 190 }]);
    expect(item?.why).toContain("Re-entry after full exit");
  });
});

describe("upsertReentryWatches", () => {
  it("adds a watch once and does not duplicate", () => {
    const closed = closedNamesFromHoldings([holding("Tesla Inc")]);
    const once = upsertReentryWatches(emptyFile(), closed);
    expect(once.watchlist).toHaveLength(1);
    const twice = upsertReentryWatches(once, closed);
    expect(twice.watchlist).toHaveLength(1);
    expect(twice.watchlist[0]!.exitRef).toBeTruthy();
  });
});
