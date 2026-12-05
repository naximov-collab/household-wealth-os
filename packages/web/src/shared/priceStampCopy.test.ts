import { describe, expect, it } from "vitest";
import {
  priceStampLabel,
  pricesFreshness,
  shareSavePriceFooter,
  worthOnStampFooter,
} from "./priceStampCopy";

describe("priceStampLabel", () => {
  it("does not label an August stamp as today", () => {
    expect(priceStampLabel("2026-08-03", "2026-09-21")).not.toMatch(/today/i);
    expect(priceStampLabel("2026-08-03", "2026-09-21")).toBe("3 August 2026");
    expect(
      priceStampLabel("2026-08-03T00:00:00.000Z", "2026-09-21"),
    ).not.toMatch(/today/i);
  });

  it("keeps today when the stamp is today", () => {
    expect(priceStampLabel("2026-09-21", "2026-09-21")).toBe("today");
  });
});

describe("price stamp sentences", () => {
  it("uses the August date on Markets and ShareSave", () => {
    expect(worthOnStampFooter(1000, "2026-08-03", "2026-09-21")).toBe(
      "Worth £1,000 on 3 August 2026",
    );
    expect(shareSavePriceFooter("2026-08-01", "2026-09-21")).toBe(
      "Options × the 1 August 2026 share price",
    );
  });
});

describe("pricesFreshness", () => {
  // Wednesday 18 Nov 2026, 10:00 local
  const wed = new Date(2026, 10, 18, 10, 0);

  it("reads as a recent update", () => {
    expect(pricesFreshness(new Date(2026, 10, 18, 9, 48).toISOString(), wed)).toEqual({
      text: "Prices updated 12 min ago",
      stale: false,
    });
    expect(pricesFreshness(new Date(2026, 10, 18, 9, 59, 50).toISOString(), wed).text).toBe(
      "Prices updated just now",
    );
    expect(pricesFreshness(new Date(2026, 10, 18, 7, 5).toISOString(), wed).text).toBe(
      "Prices updated today at 07:05",
    );
  });

  it("flags prices a trading day old as stale on a weekday", () => {
    const r = pricesFreshness(new Date(2026, 10, 16, 16, 30).toISOString(), wed);
    expect(r.stale).toBe(true);
    expect(r.text).toBe("Prices from 16 November 2026");
  });

  it("does not call Friday's close stale over the weekend", () => {
    const sun = new Date(2026, 10, 22, 11, 0);
    const r = pricesFreshness(new Date(2026, 10, 20, 17, 0).toISOString(), sun);
    expect(r.stale).toBe(false);
  });

  it("says when prices were never loaded", () => {
    expect(pricesFreshness(null, wed)).toEqual({ text: "Prices not loaded yet", stale: true });
  });
});
