import { describe, expect, it } from "vitest";
import { evidenceSentence, verdictOf, vsMarketText } from "@/features/markets/lib/evidenceCopy";

describe("evidence wording", () => {
  it("says proven only when the test opened, and lost only when it reliably went the wrong way", () => {
    expect(verdictOf({ open: true, t: 2.5, claim: "up" })).toBe("proven");
    expect(verdictOf({ open: false, t: 1.4, claim: "up" })).toBe("unproven");
    expect(verdictOf({ open: false, t: -2.4, claim: "up" })).toBe("lost");
    expect(verdictOf({ open: false, t: 2.1, claim: "down" })).toBe("lost");
    expect(verdictOf({ open: false, t: null, claim: "down" })).toBe("unproven");
  });

  it("writes one plain sentence with the past cases behind it", () => {
    expect(
      evidenceSentence({ verdict: "unproven", vsMarket: -0.024, window: "26 weeks", cases: 2643, since: "2017-Q1" }),
    ).toBe(
      "Not statistically proven to work: since 2017, shares did 2.4% worse than the market on average over the next 26 weeks (2,643 past cases).",
    );
    expect(evidenceSentence({ verdict: "proven", vsMarket: 0.12, window: "3 months", cases: 40 })).toBe(
      "Proven to work: shares did 12% better than the market on average over the next 3 months (40 past cases).",
    );
    expect(evidenceSentence({ verdict: "unproven", vsMarket: null, window: "month", cases: 0 })).toBe(
      "Not statistically proven to work: too few past cases to judge.",
    );
  });

  it("calls a tiny difference about the same", () => {
    expect(vsMarketText(0.0002)).toBe("did about the same as the market");
  });
});
