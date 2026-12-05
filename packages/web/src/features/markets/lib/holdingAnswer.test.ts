import { describe, expect, it } from "vitest";
import type { Decision, HoldingStatus } from "@investment-tracker/engine";
import { holdingAnswer } from "./holdingAnswer";

const status = (over: Partial<HoldingStatus>): HoldingStatus => ({
  symbol: "GOOGL",
  name: "Alphabet",
  weight: 0.02,
  status: "ok",
  note: "Nothing this week",
  lean: null,
  ...over,
});

describe("holding answer", () => {
  it("says Hold, with the chart's lean marked untested", () => {
    expect(holdingAnswer(status({ status: "watch", lean: "weak", note: "Watch: Trend broken" }), null)).toMatchObject({
      chip: "Hold · chart leans weak (untested)",
      tone: "neutral",
    });
    expect(holdingAnswer(status({ status: "watch", lean: "up" }), null).chip).toBe("Hold · chart leans up (untested)");
    expect(holdingAnswer(status({}), null).chip).toBe("Hold");
    expect(holdingAnswer(null, null).chip).toBe("Hold");
  });

  it("names a tested action with its amount and account", () => {
    const trim: Decision = {
      key: "swing-trim:TSLA",
      kind: "swing-trim",
      badge: "tested-edge",
      symbol: "TSLA",
      name: "Tesla",
      amountGbp: 11_750,
      owner: "Alex",
      account: "ISA",
      price: 400,
      why: "RSI 76.",
    };
    expect(holdingAnswer(status({ symbol: "TSLA", status: "action" }), trim)).toEqual({
      chip: "Swing trim · £11,750 · Alex ISA",
      tone: "warn",
      sentence: "RSI 76.",
    });
  });

  it("turns a review into a Review, not a trade", () => {
    const a = holdingAnswer(status({ status: "review", note: "Tiny position: commit or clear" }), null);
    expect(a.chip).toBe("Review");
    expect(a.sentence).toMatch(/not a trade/);
  });
});
