import { describe, expect, it } from "vitest";
import {
  expandLookthrough,
  findLookthroughFund,
  mergeIssuerExposures,
  type LookthroughFund,
} from "../src/lookthrough.js";

const SMT: LookthroughFund = {
  parentTicker: "SMT.L",
  parentNames: ["Scottish Mortgage Investment Trust", "SMT"],
  asOf: "2026-06-30",
  sourceNote: "test",
  lines: [
    { underlying: "NVDA", name: "NVIDIA", weight: 0.1, theme: "ai" },
    { underlying: "TSLA", name: "Tesla", weight: 0.05, theme: "consumer" },
  ],
};

describe("findLookthroughFund", () => {
  it("matches ticker and HL name aliases", () => {
    expect(findLookthroughFund([SMT], "SMT.L")?.parentTicker).toBe("SMT.L");
    expect(findLookthroughFund([SMT], "smt", "Scottish Mortgage Investment Trust")?.parentTicker).toBe(
      "SMT.L",
    );
    expect(findLookthroughFund([SMT], "VWRL.L")).toBeNull();
  });
});

describe("expandLookthrough", () => {
  it("scales parent value by line weights", () => {
    const slices = expandLookthrough(10_000, SMT);
    expect(slices).toHaveLength(2);
    expect(slices[0]!.underlying).toBe("NVDA");
    expect(slices[0]!.valueGbp).toBe(1_000);
    expect(slices[1]!.valueGbp).toBe(500);
  });
});

describe("mergeIssuerExposures", () => {
  it("adds look-through on top of direct holdings", () => {
    const merged = mergeIssuerExposures(
      [{ issuer: "NVDA", valueGbp: 5_000 }],
      [
        { issuer: "NVDA", valueGbp: 1_000 },
        { issuer: "TSLA", valueGbp: 500 },
      ],
    );
    const nvda = merged.find((r) => r.issuer === "NVDA")!;
    expect(nvda.directGbp).toBe(5_000);
    expect(nvda.lookthroughGbp).toBe(1_000);
    expect(nvda.totalGbp).toBe(6_000);
    expect(nvda.lookthroughShare).toBeCloseTo(1 / 6, 5);
    expect(merged[0]!.issuer).toBe("NVDA");
  });
});
