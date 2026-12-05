import { describe, expect, it } from "vitest";
import {
  buildRulesSteelman,
  buildScoutSteelmanPack,
  buildScoutRulesSteelman,
  tagNewsHeadline,
} from "./holdingSteelman";

describe("buildRulesSteelman", () => {
  it("flags weakening thesis in bear case", () => {
    const view = buildRulesSteelman({
      stats: null,
      conviction: false,
      thesis: {
        id: "TSLA",
        status: "weakening",
        note: "Growth slowing",
        updatedAt: "2026-01-01",
      },
      ruleHits: [],
      bookWeightPct: 10,
    });
    expect(view.bear.some((b) => b.includes("weakening"))).toBe(true);
    expect(view.thesisDrift).toMatch(/weakening/i);
  });

  it("tags challenging headlines", () => {
    expect(tagNewsHeadline("Company shares fall after profit warning")).toBe(
      "challenges",
    );
    expect(tagNewsHeadline("Stock rises on record earnings beat")).toBe(
      "supports",
    );
  });
});

describe("buildScoutSteelmanPack", () => {
  const base = {
    asOf: "2026-09-04",
    symbol: "MELI",
    displayName: "MercadoLibre",
    scoutWhy: "Insider cluster",
    rsi: 60,
    drawdownFromHigh: 0.22,
    growth: 0.7,
    quality: 0.7,
    conditionsSummary: "none set",
    conditionsReady: false,
    news: [] as [],
  };

  it("labels Demo fixtures as Demo snapshot", () => {
    const pack = buildScoutSteelmanPack({ ...base, isDemo: true });
    expect(pack.sections.some((s) => s.title === "Demo snapshot")).toBe(true);
    expect(pack.sections.some((s) => s.title === "Price history")).toBe(false);
  });

  it("labels Live prices as Price history", () => {
    const pack = buildScoutSteelmanPack({ ...base, isDemo: false });
    expect(pack.sections.some((s) => s.title === "Price history")).toBe(true);
    expect(pack.sections.some((s) => s.title === "Demo snapshot")).toBe(false);
  });

  it("names RSI on the tape, not a 6-month momentum score", () => {
    const pack = buildScoutSteelmanPack({ ...base, isDemo: false });
    const tape = pack.sections.find((s) => s.title === "Price history");
    expect(tape?.bullets.some((b) => /^RSI 60$/.test(b))).toBe(true);
    expect(tape?.bullets.some((b) => /Momentum 60/.test(b))).toBe(false);
  });

  it("phrases Ideas rules with price history in Live", () => {
    const view = buildScoutRulesSteelman({
      rsi: 50,
      drawdownFromHigh: 0.1,
      growth: 0.5,
      quality: 0.8,
      conditionsReady: true,
      scoutWhy: "Study",
      isDemo: false,
    });
    expect(view.bull.some((b) => b.includes("price history"))).toBe(true);
  });
});
