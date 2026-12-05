import { describe, expect, it } from "vitest";
import type { ContributionRow, PortfolioEvent } from "@investment-tracker/engine";
import { listClosedNames, readDeadMoney, readFillTiming } from "./insightFills";
import {
  readBenchmark,
  readConcentration,
  readHelperDrag,
  readPad,
} from "./insightSignals";
import type { TaggedHolding } from "./portfolioTypes";

function holding(
  stock: string,
  account: "ISA" | "SIPP",
  mv: number,
  extra: Partial<TaggedHolding> = {},
): TaggedHolding {
  return {
    account,
    stock,
    owner: "Alex",
    buysQty: extra.heldQty ?? 10,
    sellsQty: extra.sellsQty ?? 0,
    otherInQty: 0,
    otherOutQty: 0,
    totalCostIn: extra.heldCost ?? mv,
    totalProceeds: extra.totalProceeds ?? 0,
    corpCashIn: 0,
    corpCashOut: 0,
    realizedPnl: extra.realizedPnl ?? 0,
    heldQty: extra.heldQty ?? 10,
    heldCost: extra.heldCost ?? mv * 0.9,
    tradeCount: 1,
    openLots: extra.openLots ?? [
      { acquiredOn: "2024-01-15", qty: 10, costGbp: mv * 0.9, source: "BUY" },
    ],
    warnings: [],
    eventsLog: extra.eventsLog ?? [],
  };
}

const mvOf = (_o: string, _a: string, stock: string) => {
  if (stock === "Tesla Inc") return 80;
  if (stock === "Unilever plc") return 20;
  return 10;
};

describe("readBenchmark", () => {
  it("says ahead when TWR beats the path", () => {
    const r = readBenchmark({
      presetLabel: "VWRL",
      twrAlphaAnnual: 0.03,
      portfolioTwr: 0.1,
      portfolioXirr: 0.08,
    });
    expect(r.signal).toMatch(/Ahead/);
    expect(r.tone).toBe("positive");
  });

  it("says behind when TWR trails", () => {
    const r = readBenchmark({
      presetLabel: "7% path",
      twrAlphaAnnual: -0.04,
      portfolioTwr: 0.03,
      portfolioXirr: 0.02,
    });
    expect(r.signal).toMatch(/Behind/);
  });
});

describe("readConcentration", () => {
  it("flags a name over the soft cap without blending wrappers", () => {
    const r = readConcentration({
      holdings: [
        holding("Tesla Inc", "ISA", 80),
        holding("Tesla Inc", "SIPP", 80),
        holding("Unilever plc", "SIPP", 20),
      ],
      marketValueOf: (o, a, s) => (s === "Tesla Inc" ? 80 : 20),
    });
    expect(r.householdPct).toBeGreaterThan(25);
    expect(r.bothWrappers).toBe(true);
    expect(r.why).toMatch(/ISA and SIPP/);
  });
});

describe("readHelperDrag", () => {
  it("names helper and drag from contribution", () => {
    const rows: ContributionRow[] = [
      {
        key: "a",
        label: "Helper Co",
        account: "ISA",
        realizedPnl: 100,
        unrealisedPnl: 50,
        totalContribution: 150,
        marketValue: 400,
        heldCost: 250,
        weight: 0.6,
      },
      {
        key: "b",
        label: "Drag Co",
        account: "SIPP",
        realizedPnl: -20,
        unrealisedPnl: -80,
        totalContribution: -100,
        marketValue: 200,
        heldCost: 300,
        weight: 0.4,
      },
    ];
    const r = readHelperDrag(rows);
    expect(r.helperLabel).toBe("Helper Co");
    expect(r.dragLabel).toBe("Drag Co");
    expect(r.why).toMatch(/review/i);
  });
});

describe("readPad", () => {
  it("stays quiet when lots are old", () => {
    const r = readPad([holding("Tesla Inc", "ISA", 80)], "2026-08-18", 30);
    expect(r.signal).toMatch(/Nothing bought/i);
  });

  it("reports clock off when min days is zero", () => {
    const r = readPad([holding("Tesla Inc", "ISA", 80)], "2026-08-18", 0);
    expect(r.signal).toMatch(/off/i);
  });
});

describe("listClosedNames + timing", () => {
  const events: PortfolioEvent[] = [
    {
      dt: "2025-03-01",
      sortKey: 50,
      account: "ISA",
      kind: "BUY",
      stock: "NVIDIA Corp",
      qty: 10,
      cash: -1000,
      costDelta: 1000,
      factor: 1,
      childStock: "",
      note: "BUY",
      rawDesc: "NVIDIA Corp",
      reference: "B1",
      unitCostP: 10000,
    },
    {
      dt: "2025-11-04",
      sortKey: 50,
      account: "ISA",
      kind: "SELL",
      stock: "NVIDIA Corp",
      qty: 10,
      cash: 1600,
      costDelta: 0,
      factor: 1,
      childStock: "",
      note: "SELL",
      rawDesc: "NVIDIA Corp",
      reference: "S1",
      unitCostP: 16000,
    },
    {
      dt: "2023-01-01",
      sortKey: 50,
      account: "ISA",
      kind: "BUY",
      stock: "Tesla Inc",
      qty: 10,
      cash: -2000,
      costDelta: 2000,
      factor: 1,
      childStock: "",
      note: "BUY",
      rawDesc: "Tesla Inc",
      reference: "B2",
      unitCostP: 20000,
    },
    {
      dt: "2024-06-01",
      sortKey: 50,
      account: "ISA",
      kind: "BUY",
      stock: "Tesla Inc",
      qty: 10,
      cash: -1200,
      costDelta: 1200,
      factor: 1,
      childStock: "",
      note: "BUY",
      rawDesc: "Tesla Inc",
      reference: "B3",
      unitCostP: 12000,
    },
  ];

  it("lists sold names with last sell date", () => {
    const closed = listClosedNames(
      [
        holding("NVIDIA Corp", "ISA", 0, {
          heldQty: 0,
          heldCost: 0,
          sellsQty: 10,
          realizedPnl: 600,
          openLots: [],
        }),
      ],
      events,
    );
    expect(closed[0]?.stock).toBe("NVIDIA Corp");
    expect(closed[0]?.lastSellDate).toBe("2025-11-04");
    expect(closed[0]?.lastSellPriceGbp).toBeCloseTo(160);
  });

  it("flags later cheaper buys", () => {
    const rows = readFillTiming(events);
    expect(rows.some((r) => r.stock === "Tesla Inc" && /cheaper/.test(r.signal))).toBe(
      true,
    );
  });
});

describe("readDeadMoney", () => {
  it("mutes a flat name when thesis is intact", () => {
    const rows = readDeadMoney({
      holdings: [
        holding("Unilever plc", "SIPP", 20, {
          heldCost: 20,
          openLots: [
            { acquiredOn: "2024-01-15", qty: 10, costGbp: 20, source: "BUY" },
          ],
        }),
      ],
      marketValueOf: () => 20.5,
      thesis: new Map([
        ["ULVR.L", { id: "ULVR.L", status: "intact", note: "", updatedAt: "" }],
      ]),
      asOf: "2026-08-18",
    });
    expect(rows[0]?.muted).toBe(true);
  });
});
