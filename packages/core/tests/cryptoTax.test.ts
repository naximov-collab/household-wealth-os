import { describe, expect, it } from "vitest";
import {
  cryptoAllocation,
  cryptoMarketValue,
  cryptoPositionsToNetWorthLines,
  cryptoUnrealised,
  totalCryptoValue,
} from "../src/crypto";
import {
  buildTaxForesightReport,
  emptyTaxHousehold,
  taxYearForDate,
} from "../src/tax";
import {
  buildDemoCryptoPositions,
  buildDemoTaxHousehold,
} from "../src/demoCryptoTax";

describe("crypto", () => {
  it("values positions from price × qty", () => {
    const p = buildDemoCryptoPositions()[0];
    expect(cryptoMarketValue(p)).toBeCloseTo(0.12 * 52_000, 0);
    expect(cryptoUnrealised(p)).toBeGreaterThan(0);
  });

  it("supports fractional quantities below one", () => {
    const btc = {
      id: "t1",
      asset: "BTC",
      quantity: 0.078,
      costGbp: 2_500,
      priceGbp: 50_000,
      person: "alex" as const,
    };
    const eth = {
      id: "t2",
      asset: "ETH",
      quantity: 1.5,
      costGbp: 3_000,
      priceGbp: 2_000,
      person: "alex" as const,
    };
    expect(cryptoMarketValue(btc)).toBeCloseTo(3_900, 2);
    expect(totalCryptoValue([btc, eth])).toBeCloseTo(3_900 + 3_000, 2);
  });

  it("prefers price × qty over a zero marketValue override", () => {
    const p = {
      id: "t3",
      asset: "SOL",
      quantity: 0.5,
      costGbp: 40,
      priceGbp: 100,
      marketValueGbp: 0,
      person: "alex" as const,
    };
    expect(cryptoMarketValue(p)).toBe(50);
  });

  it("exports NW lines and allocation", () => {
    const pos = buildDemoCryptoPositions();
    const lines = cryptoPositionsToNetWorthLines(pos, "2026-08-04");
    expect(lines.every((l) => l.moduleId === "crypto")).toBe(true);
    expect(totalCryptoValue(pos)).toBeGreaterThan(0);
    const alloc = cryptoAllocation(pos);
    expect(alloc.length).toBe(2);
    expect(alloc.reduce((s, a) => s + a.weight, 0)).toBeCloseTo(1);
  });
});

describe("tax foresight", () => {
  it("builds bars and checklist for demo household", () => {
    const report = buildTaxForesightReport(buildDemoTaxHousehold());
    expect(report.checklist.length).toBeGreaterThan(3);
    expect(report.bars.some((b) => b.label.includes("ISA"))).toBe(true);
    expect(report.bars.some((b) => b.tone === "ok" || b.tone === "warn")).toBe(
      true,
    );
    expect(report.notes.some((n) => n.toLowerCase().includes("educational"))).toBe(
      true,
    );
  });

  it("a net capital loss does not enlarge the CGT annual exempt amount", () => {
    const h = emptyTaxHousehold("2026-27");
    h.byPerson[0].realisedCgt = -1_000;
    h.byPerson[0].cryptoGains = 0;
    const cgt = buildTaxForesightReport(h).bars.find((b) => b.id === "alex-cgt")!;
    expect(cgt.limit).toBe(3_000);
    expect(cgt.remaining).toBe(3_000);
    expect(cgt.usedRatio).toBe(0);
    expect(cgt.tone).toBe("ok");
  });

  it("tax year helper around 6 April", () => {
    expect(taxYearForDate(new Date("2026-03-01"))).toBe("2025-26");
    expect(taxYearForDate(new Date("2026-04-06"))).toBe("2026-27");
  });

  it("empty household has two people", () => {
    expect(emptyTaxHousehold().byPerson).toHaveLength(2);
  });
});
