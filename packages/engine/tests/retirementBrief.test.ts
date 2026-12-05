import { describe, expect, it } from "vitest";
import {
  briefSentence,
  classifySymbol,
  dividendCutInLastThreeYears,
  holdingBriefLabel,
  latestTwoSoft,
  sleeveSplit,
  technicalsFromCloses,
  type BriefTape,
  type ClassifyInput,
} from "../src/retirementBrief.js";

function years(from: number, n: number, total = 1): { year: number; total: number }[] {
  return Array.from({ length: n }, (_, i) => ({ year: from + i, total }));
}

function yields(n: number, value: number): number[] {
  return Array.from({ length: n }, () => value);
}

function base(over: Partial<ClassifyInput> = {}): ClassifyInput {
  return {
    dividendYears: [],
    trailingYield: null,
    yieldHistory: [],
    payoutRatio: null,
    valuationMultiple: null,
    valuationHistory: [],
    businessBroke: false,
    price: 100,
    tape: null,
    ...over,
  };
}

const flatTape: BriefTape = {
  aboveMa200: true,
  aboveMa50w: true,
  bandPos: 0.5,
  weeklyMacdUp: true,
  mom12m: 0.1,
  vol3y: 0.2,
  maxDrawdown5y: 0.3,
  belowHigh5y: 0,
};

describe("retirement brief classification", () => {
  it("does not treat a five-year high as a role", () => {
    const row = classifySymbol(
      base({ tape: { ...flatTape, belowHigh5y: 0 } }),
    );
    expect(row.role).toBe("none");
    expect(row.nearHigh).toBe(true);
    expect(row.sleeve).toBeNull();
  });

  it("rejects a short dividend record and a thin yield", () => {
    const short = classifySymbol(
      base({
        dividendYears: years(2022, 3),
        trailingYield: 0.04,
        yieldHistory: yields(40, 0.04),
      }),
    );
    expect(short.role).toBe("none");
    const thinYield = classifySymbol(
      base({
        dividendYears: years(2016, 9),
        trailingYield: 0.01,
        yieldHistory: yields(40, 0.01),
      }),
    );
    expect(thinYield.sleeve).not.toBe("income");
    expect(thinYield.role).not.toBe("build");
  });

  it("builds a covered income name and will not also call it growth", () => {
    const row = classifySymbol(
      base({
        dividendYears: years(2016, 9, 2),
        trailingYield: 0.05,
        yieldHistory: yields(40, 0.03),
        payoutRatio: 0.5,
        valuationMultiple: 8,
        valuationHistory: [30, 28, 26, 24, 22],
      }),
    );
    expect(row.sleeve).toBe("income");
    expect(row.role).toBe("build");
    expect(row.why).toBe("covered");
    expect(row.band).toBe("cheap");
  });

  it("marks a dividend cut as an exit case, not an income build", () => {
    const series = [
      ...years(2018, 5, 2),
      { year: 2023, total: 2 },
      { year: 2024, total: 1 },
    ];
    expect(dividendCutInLastThreeYears(series)).toBe(true);
    const row = classifySymbol(
      base({
        dividendYears: series,
        trailingYield: 0.03,
        yieldHistory: yields(40, 0.03),
      }),
    );
    expect(row.role).toBe("broken");
    expect(row.why).toBe("cut");
    expect(row.sleeve).toBe("income");
  });

  it("keeps a rich income name off the build list", () => {
    const row = classifySymbol(
      base({
        dividendYears: years(2016, 9, 1),
        trailingYield: 0.021,
        yieldHistory: yields(40, 0.05),
        price: 100,
      }),
    );
    expect(row.role).toBe("rich");
    expect(row.cheapPrice).not.toBeNull();
    expect(row.cheapPrice!).toBeLessThan(100);
  });

  it("blocks a typical growth name when the long trend is down", () => {
    const down = classifySymbol(
      base({
        valuationMultiple: 18,
        valuationHistory: [10, 14, 16, 18, 22, 24],
        tape: { ...flatTape, aboveMa200: false, weeklyMacdUp: false, belowHigh5y: 0.2 },
      }),
    );
    expect(down.role).toBe("none");
    expect(down.sleeve).toBe("growth");
    const cheap = classifySymbol(
      base({
        valuationMultiple: 10,
        valuationHistory: [20, 22, 24, 26, 28, 30],
        tape: { ...flatTape, aboveMa200: false, weeklyMacdUp: false, belowHigh5y: 0.4 },
      }),
    );
    expect(cheap.role).toBe("build");
    expect(cheap.why).toBe("cheap");
  });

  it("breaks a growth name only when both series are soft twice", () => {
    expect(latestTwoSoft([0.2, 0.2, 0.2, 0.01, 0.01], [0.2, 0.2, 0.2, 0.01, 0.01])).toBe(
      true,
    );
    expect(latestTwoSoft([0.2, 0.01], [0.2, 0.01])).toBe(false);
    const row = classifySymbol(base({ businessBroke: true, price: 50 }));
    expect(row.role).toBe("broken");
    expect(row.why).toBe("soft");
  });
});

describe("holding actions", () => {
  const rich = classifySymbol(
    base({
      dividendYears: years(2016, 9, 1),
      trailingYield: 0.021,
      yieldHistory: yields(40, 0.05),
      price: 100,
    }),
  );

  it("locks a young lot and allows a rebuy once the lot is old and the gap clears costs", () => {
    const locked = holdingBriefLabel({
      role: "broken",
      lotAcquiredOn: "2026-09-20",
      asOf: "2026-09-24",
      minHoldDays: 30,
      price: 10,
      cheapPrice: 8,
      roundTripPct: 0.02,
      rebuyGate: true,
      exitGate: true,
    });
    expect(locked.action).toBe("locked");
    expect(locked.lockedUntil).toBe("2026-10-20");

    const rebuy = holdingBriefLabel({
      role: rich.role,
      lotAcquiredOn: "2024-01-15",
      asOf: "2026-09-24",
      minHoldDays: 30,
      price: rich.price,
      cheapPrice: rich.cheapPrice,
      roundTripPct: 0.02,
      rebuyGate: true,
      exitGate: true,
    });
    expect(rebuy.action).toBe("rebuy");
  });

  it("holds when the gap does not clear the round trip", () => {
    const held = holdingBriefLabel({
      role: "rich",
      lotAcquiredOn: "2024-01-15",
      asOf: "2026-09-24",
      minHoldDays: 30,
      price: 100,
      cheapPrice: 99,
      roundTripPct: 0.025,
      rebuyGate: true,
      exitGate: true,
    });
    expect(held.action).toBe("hold");
    expect(held.costsEatGap).toBe(true);
    expect(
      briefSentence("ULVR.L", { ...rich, cheapPrice: 99, price: 100 }, held),
    ).toMatch(/does not clear dealing costs/);
  });

  it("does not sell when the twelve-month check is closed", () => {
    const held = holdingBriefLabel({
      role: "rich",
      lotAcquiredOn: "2024-01-15",
      asOf: "2026-09-24",
      minHoldDays: 30,
      price: 100,
      cheapPrice: 70,
      roundTripPct: 0.02,
      rebuyGate: false,
      exitGate: false,
    });
    expect(held.action).toBe("hold");
    expect(held.gateClosed).toBe("rebuy");
  });
});

describe("sleeve split", () => {
  it("puts the next deploy toward the sleeve that is short of the guide", () => {
    const split = sleeveSplit(
      [
        { valueGbp: 12_000, sleeve: "income" },
        { valueGbp: 60_000, sleeve: "growth" },
        { valueGbp: 28_000, sleeve: "unclassified" },
      ],
      0.3,
      5_000,
    );
    expect(split.incomePct).toBeCloseTo(0.12, 2);
    expect(split.growthPct).toBeCloseTo(0.6, 2);
    expect(split.incomeTarget).toBe(0.3);
    expect(split.growthTarget).toBeCloseTo(0.7, 5);
    expect(split.deployIncomeGbp + split.deployGrowthGbp).toBeCloseTo(5_000, 5);
    expect(split.deployIncomeGbp).toBeGreaterThan(split.deployGrowthGbp);
    expect(split.favours).toBe("income");
  });
});

describe("technicals", () => {
  it("reads a rising series as an uptrend and does not invent a sale", () => {
    const closes = Array.from({ length: 400 }, (_, i) => 100 + i);
    const tape = technicalsFromCloses(closes);
    expect(tape.aboveMa200).toBe(true);
    expect(tape.belowHigh5y).toBeCloseTo(0, 5);
    const row = classifySymbol(base({ tape, price: closes.at(-1)! }));
    expect(row.role).toBe("none");
    expect(row.nearHigh).toBe(true);
  });
});
