import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyseHlWorkbook } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const samplePath = join(here, "../../../data/samples/Demo.xlsx");
const goldenPath = join(here, "golden/positions.json");

interface Golden {
  summary: {
    total_realized_pnl: number;
    total_held_cost: number;
    open_positions: number;
    lines: number;
  };
  positions: Array<{
    account: string;
    stock: string;
    buys_qty: number;
    sells_qty: number;
    held_qty: number;
    held_cost: number;
    total_cost_in: number;
    total_proceeds: number;
    realized_pnl: number;
    trade_count: number;
  }>;
}

describe("HL engine golden tests (Demo.xlsx)", () => {
  const buf = readFileSync(samplePath);
  const golden = JSON.parse(readFileSync(goldenPath, "utf-8")) as Golden;
  const { results, summary } = analyseHlWorkbook(buf);

  it("matches portfolio summary totals", () => {
    expect(summary.totalRealizedPnl).toBeCloseTo(golden.summary.total_realized_pnl, 2);
    expect(summary.totalHeldCost).toBeCloseTo(golden.summary.total_held_cost, 2);
    expect(summary.openPositions).toBe(golden.summary.open_positions);
    expect(summary.lines).toBe(golden.summary.lines);
  });

  it("matches each position line (qty, cost, realised P&L)", () => {
    const byKey = new Map(
      results.map((r) => [`${r.account}|${r.stock}`, r] as const),
    );

    for (const g of golden.positions) {
      const key = `${g.account}|${g.stock}`;
      const r = byKey.get(key);
      expect(r, `missing position ${key}`).toBeTruthy();
      if (!r) continue;
      expect(r.buysQty, `${key} buys`).toBeCloseTo(g.buys_qty, 5);
      expect(r.sellsQty, `${key} sells`).toBeCloseTo(g.sells_qty, 5);
      expect(r.heldQty, `${key} held`).toBeCloseTo(g.held_qty, 5);
      expect(r.heldCost, `${key} held_cost`).toBeCloseTo(g.held_cost, 2);
      expect(r.totalCostIn, `${key} cost_in`).toBeCloseTo(g.total_cost_in, 2);
      expect(r.totalProceeds, `${key} proceeds`).toBeCloseTo(g.total_proceeds, 2);
      expect(r.realizedPnl, `${key} pnl`).toBeCloseTo(g.realized_pnl, 2);
      expect(r.tradeCount, `${key} trades`).toBe(g.trade_count);
    }
  });

  it("leaves the NatWest sale of transferred-in shares out of profit", () => {
    const nw = results.find(
      (r) => r.stock === "NatWest Group plc" && r.account === "ISA",
    );
    expect(nw).toBeTruthy();
    expect(nw!.warnings.some((w) => w.includes("arrived without a purchase"))).toBe(true);
    expect(nw!.realizedPnl).toBe(0);
    expect(nw!.excludedProceeds).toBeCloseTo(4000.00, 2);
    expect(summary.excludedProceeds).toBeCloseTo(4000.00, 2);
  });
});
