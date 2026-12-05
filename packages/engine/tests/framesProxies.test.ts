import { describe, expect, it } from "vitest";
import { scoreFramesProxies } from "../../../scripts/lib/frames-proxies.mjs";

describe("frames proxies", () => {
  it("publishes null when the inputs never arrived", () => {
    expect(
      scoreFramesProxies({
        revenue: null,
        netIncome: null,
        operatingCashFlow: null,
        assets: 20_000,
      }),
    ).toEqual({ growth: null, quality: null });
  });

  it("keeps a real turnover of 0.375 and a computed quality of 0.5", () => {
    expect(
      scoreFramesProxies({
        revenue: 625,
        netIncome: null,
        operatingCashFlow: null,
        assets: 10_000,
      }),
    ).toEqual({ growth: 0.375, quality: null });
    expect(
      scoreFramesProxies({
        revenue: 100,
        netIncome: 5,
        operatingCashFlow: null,
        assets: null,
      }),
    ).toEqual({ growth: null, quality: 0.5 });
  });
});
