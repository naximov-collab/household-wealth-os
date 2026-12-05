import { describe, expect, it } from "vitest";
import {
  noticeFromStoredAlert,
  reviewItemTitle,
  reviewKindChip,
  tapeAlertNotice,
  watchConditionPlain,
} from "../src/householdCopy.js";

describe("tapeAlertNotice", () => {
  it("explains a drawdown in household language", () => {
    const n = tapeAlertNotice("drawdown-at-least", "AXON", {
      pctBelowHigh: 36,
    });
    expect(n.chip).toBe("Below year high");
    expect(n.what).toMatch(/36%/);
    expect(n.what).toMatch(/highest price/);
    expect(n.why.toLowerCase()).not.toMatch(/drawdown/);
    expect(n.next).toMatch(/Open the chart/);
  });
});

describe("noticeFromStoredAlert", () => {
  it("rewrites a stored tape message so old firings still read clearly", () => {
    const n = noticeFromStoredAlert(
      "drawdown-at-least",
      "AXON",
      "AXON 36% below 52-week high",
    );
    expect(n.chip).toBe("Below year high");
    expect(n.what).toContain("36%");
    expect(n.next).toMatch(/decide/);
  });

  it("rewrites a ready-to-look ping into checks-passed copy", () => {
    const n = noticeFromStoredAlert(
      "ready-to-look",
      "ASML",
      "ASML watch conditions met — ready to look",
    );
    expect(n.chip).toBe("Checks passed");
    expect(n.what).toMatch(/watch check/i);
    expect(n.next).toMatch(/pass/);
  });
});

describe("reviewKindChip", () => {
  it("uses short household chips instead of jargon", () => {
    expect(reviewKindChip("clearance-expiring")).toBe("Window closing");
    expect(reviewKindChip("ready-to-look")).toBe("Checks passed");
    expect(reviewKindChip("rule-hit")).toBe("Swing check");
  });
});

describe("reviewItemTitle", () => {
  it("names the decision, not the internal kind", () => {
    expect(reviewItemTitle("ready-to-look", "AXON")).toMatch(/checks passed/i);
    expect(reviewItemTitle("deploy", undefined, { monthlyGbp: 5000 })).toMatch(
      /5,000/,
    );
  });
});

describe("watchConditionPlain", () => {
  it("names the RSI check, not a separate momentum score", () => {
    expect(watchConditionPlain({ kind: "rsi-below", value: 30 })).toBe(
      "RSI at or below 30",
    );
    expect(watchConditionPlain({ kind: "rsi-above", value: 55 })).toBe(
      "RSI at or above 55",
    );
    expect(watchConditionPlain({ kind: "drawdown-at-least", value: 0.36 })).toBe(
      "At least 36% below the year high",
    );
  });
});
