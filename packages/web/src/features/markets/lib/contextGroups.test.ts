import { describe, expect, it } from "vitest";
import type { DecisionContext } from "@investment-tracker/engine";
import { groupContext } from "@/features/markets/lib/contextGroups";

const broken = (symbol: string): DecisionContext => ({
  symbol,
  label: "Watch: trend broken",
  lean: "weak",
  why: "The weekly trend is broken. Not an instruction to sell. Not statistically proven to work: since 2017, shares did 2.4% worse than the market on average over the next 26 weeks (2,643 past cases).",
});
const roomToAdd = (symbol: string): DecisionContext => ({
  symbol,
  label: "Watch: room to add",
  lean: "up",
  why: "Turning up. Not statistically proven to work: since 2017, shares did 2.1% better than the market on average over the next 26 weeks (3,775 past cases).",
});
const swing = (symbol: string): DecisionContext => ({
  symbol,
  label: "RSI 77: your swing line",
  lean: "weak",
  why: "Daily RSI is at or over 70. Selling a slice here and buying back lower: on X, 22 past swings lost 2.9% each after costs; across 19,284 past swings on the list, lost 0.6% a swing after costs. Shown for context, not as an action.",
});

describe("groupContext", () => {
  it("puts each reading on one row with every company showing it", () => {
    const groups = groupContext([broken("BABA"), broken("BIDU"), roomToAdd("TSLA")]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ title: "Trend broken", symbols: ["BABA", "BIDU"] });
    expect(groups[0]!.reason).toBe(
      "Not statistically proven to work: since 2017, shares did 2.4% worse than the market on average over the next 26 weeks (2,643 past cases). Not a reason to sell.",
    );
    expect(groups[1]!.reason).toContain("2.1% better");
    expect(groups[1]!.reason).toContain("Not a reason to buy.");
  });

  it("shows a company with opposite readings once, as mixed", () => {
    const groups = groupContext([swing("WKL.AS"), roomToAdd("WKL.AS"), swing("CRM")]);
    const mixed = groups.find((g) => g.title === "Readings point both ways");
    expect(mixed?.symbols).toEqual(["WKL.AS"]);
    const sw = groups.find((g) => g.title === "Overbought, your swing line");
    expect(sw?.symbols).toEqual(["CRM"]);
    expect(sw?.reason).toBe(
      "Has lost money in the past: selling a slice at this level and buying back lower lost 0.6% a swing after costs, across 19,284 past swings. Not a reason to sell.",
    );
    expect(groups.flatMap((g) => g.symbols).filter((s) => s === "WKL.AS")).toHaveLength(1);
  });

  it("counts two tickers of one company once", () => {
    const groups = groupContext([broken("GOOG"), broken("GOOGL")], {
      GOOG: "Alphabet Inc NPV C",
      GOOGL: "Alphabet Inc NPV C",
    });
    expect(groups).toEqual([expect.objectContaining({ symbols: ["GOOG"] })]);
  });
});

describe("groupContext without figures", () => {
  it("says untested plainly and never titles a row as an order", () => {
    const groups = groupContext([
      { symbol: "ULVR.L", label: "Watch: exit", lean: "weak", why: "Weakness under the surface. Not an instruction to sell." },
      { symbol: "MSTR", label: "RSI 72: your swing line", lean: "weak", why: "Daily RSI is at or over 70. Selling a slice here: MSTR has no past swings under this rule; this exact rule has not been tested across the list. Shown for context, not as an action." },
    ]);
    expect(groups.find((g) => g.symbols[0] === "ULVR.L")).toMatchObject({
      title: "Chart leans to exit",
      reason: "Weakness under the surface. Not tested yet: no past record to judge it by. Not a reason to sell.",
    });
    expect(groups.find((g) => g.symbols[0] === "MSTR")?.reason).toBe(
      "Not tested yet: no past record to judge it by. Not a reason to sell.",
    );
  });
});
