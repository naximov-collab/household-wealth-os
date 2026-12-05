import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  analyseFromTransactions,
  analyseHlWorkbook,
  canonicalStock,
  inferHlCsvAccountDetail,
  parseAndValidateWorkbook,
  parseHlWorkbook,
  readHlCsvIdentity,
  type RawTransaction,
} from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));

/** Alex's SIPP activity export for the two closing sales (30 Nov 2026). */
const SIPP_SALE_CSV = `Portfolio Summary
Client Name:,Mr Alex Doe
Client Number:,1234567
Valuation as at,30-11-2026 15:23

Trade date,Settle date,Reference,Description,Unit cost (p),Quantity,Value (£)
"30/11/2026","02/12/2026","S500000001","The Magnum Ice Cream Company NPV 13 @  1500","1500","13.000000","188.05"
"30/11/2026","02/12/2026","S500000002","Unilever plc ORD 3.5p 57 @  4992.6","4992.6","57.000000","2838.83"
"10/11/2026","10/11/2026","Transfer","Transfer from Income Account ","n/a","n/a","7.90"
"09/11/2026","09/11/2026","INTEREST","Interest From 10/10/2026 TO 09/11/2026","n/a","n/a","0.33"
"04/11/2026","04/11/2026","MANAGE FEE","HL SIPP To A/C 01C0123456720","n/a","n/a","-12.50"
`;

const PARENT_PX = 41.595;
const CHILD_PX = 11.237;
const COST = 3195.08;

function buy(
  date: string,
  account: string,
  qty: number,
  cost: number,
  ref = "B1",
): RawTransaction {
  return {
    account,
    tradeDate: date,
    settleDate: date,
    reference: ref,
    description: "Unilever plc",
    unitCostP: null,
    quantity: qty,
    valueGbp: -cost,
  };
}

function line(out: ReturnType<typeof analyseFromTransactions>, account: string, stock: string) {
  return out.results.find((r) => r.account === account && r.stock === stock);
}

describe("Unilever Dec 2025 demerger and consolidation", () => {
  it("canonicalises Magnum NPV rows onto one name", () => {
    expect(canonicalStock("The Magnum Ice Cream Company NPV 13 @  1500")).toBe(
      "The Magnum Ice Cream Company",
    );
    expect(canonicalStock("Unilever plc ORD 3.5p 57 @  4992.6")).toBe("Unilever plc");
  });

  it("turns 65 SIPP shares into 57 Unilever and 13 Magnum, and cashes the fraction", () => {
    const isa = analyseFromTransactions([buy("2024-06-01", "ISA", 65, COST)]);
    const sipp = analyseFromTransactions([buy("2024-06-01", "SIPP", 65, COST)]);
    const ulIsa = line(isa, "ISA", "Unilever plc")!;
    const mgIsa = line(isa, "ISA", "The Magnum Ice Cream Company")!;
    const ul = line(sipp, "SIPP", "Unilever plc")!;
    const mg = line(sipp, "SIPP", "The Magnum Ice Cream Company")!;

    expect(ul.heldQty).toBe(57);
    expect(ul.buysQty).toBe(65);
    expect(mg.heldQty).toBe(13);
    expect(mg.otherInQty).toBe(13);
    expect(ul.openLots[0]?.qty).toBe(57);
    expect(mg.openLots[0]?.qty).toBe(13);

    const parentMv = 65 * PARENT_PX;
    const childMv = 13 * CHILD_PX;
    const childCost = COST * (childMv / (parentMv + childMv));
    const parentCost = COST - childCost;
    expect(mg.heldCost).toBeCloseTo(childCost, 2);
    expect(ulIsa.heldCost).toBeCloseTo(parentCost, 2);
    // The £37.66 SIPP credit reduces Unilever's cost; it is not a second disposal.
    expect(ul.heldCost).toBeCloseTo(parentCost - 37.66, 2);
    expect(ul.corpCashIn).toBeCloseTo(37.66, 2);
    expect(ul.realizedPnl).toBe(0);
    expect(mg.heldCost + ul.heldCost).toBeCloseTo(COST - 37.66, 2);
    expect(ul.warnings).toEqual([]);
    expect(mg.warnings).toEqual([]);
  });

  it("floors a holding that does not divide cleanly", () => {
    const out = analyseFromTransactions([buy("2024-06-01", "ISA", 67, 3000)]);
    // 67 / 5 = 13.4 → 13 Magnum. 67 × 8/9 = 59.555… → 59 Unilever.
    expect(line(out, "ISA", "The Magnum Ice Cream Company")?.heldQty).toBe(13);
    expect(line(out, "ISA", "Unilever plc")?.heldQty).toBe(59);
  });

  it("leaves a purchase made after the reorganisation untouched", () => {
    const out = analyseFromTransactions([buy("2026-01-15", "SIPP", 10, 500)]);
    const ul = line(out, "SIPP", "Unilever plc")!;
    expect(ul.heldQty).toBe(10);
    expect(ul.heldCost).toBeCloseTo(500, 2);
    expect(ul.realizedPnl).toBe(0);
    expect(line(out, "SIPP", "The Magnum Ice Cream Company")).toBeUndefined();
  });

  it("closes both lines when the SIPP sale CSV follows the 65-share history", () => {
    const parsed = parseAndValidateWorkbook(new TextEncoder().encode(SIPP_SALE_CSV));
    expect(parsed.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(parsed.transactions.every((t) => t.account === "SIPP")).toBe(true);
    expect(inferHlCsvAccountDetail(SIPP_SALE_CSV)).toEqual({
      account: "SIPP",
      confident: true,
    });
    expect(readHlCsvIdentity(SIPP_SALE_CSV)).toEqual({
      clientName: "Mr Alex Doe",
      clientNumber: "1234567",
    });

    const held = analyseFromTransactions([buy("2024-06-01", "SIPP", 65, COST)]);
    const ulCost = line(held, "SIPP", "Unilever plc")!.heldCost;
    const mgCost = line(held, "SIPP", "The Magnum Ice Cream Company")!.heldCost;

    const sells = parsed.transactions.filter((t) => t.reference.startsWith("S"));
    const out = analyseFromTransactions([
      buy("2024-06-01", "SIPP", 65, COST),
      ...sells,
    ]);
    const ul = line(out, "SIPP", "Unilever plc")!;
    const mg = line(out, "SIPP", "The Magnum Ice Cream Company")!;

    expect(ul.heldQty).toBe(0);
    expect(mg.heldQty).toBe(0);
    expect(ul.heldCost).toBe(0);
    expect(mg.heldCost).toBe(0);
    expect(ul.sellsQty).toBe(57);
    expect(mg.sellsQty).toBe(13);
    expect(ul.totalProceeds).toBeCloseTo(2838.83, 2);
    expect(mg.totalProceeds).toBeCloseTo(188.05, 2);
    expect(ul.realizedPnl).toBeCloseTo(2838.83 - ulCost, 2);
    expect(mg.realizedPnl).toBeCloseTo(188.05 - mgCost, 2);
    expect(ul.excludedProceeds ?? 0).toBe(0);
    expect(mg.excludedProceeds ?? 0).toBe(0);
    expect(out.summary.excludedProceeds ?? 0).toBe(0);
    expect(out.excludedSales).toEqual([]);
    const warnings = [...ul.warnings, ...mg.warnings].join(" ");
    expect(warnings).not.toMatch(/ShareSave|without a purchase/i);
  });

  it("closes the 65-share SIPP history in Demo.xlsx once the sale CSV is added", () => {
    const sample = readFileSync(join(here, "../../../data/samples/Demo.xlsx"));
    const before = analyseHlWorkbook(sample);
    const ulBefore = before.results.find(
      (r) => r.account === "SIPP" && r.stock === "Unilever plc",
    )!;
    const mgBefore = before.results.find(
      (r) => r.account === "SIPP" && r.stock === "The Magnum Ice Cream Company",
    )!;
    expect(ulBefore.buysQty).toBe(65);
    expect(ulBefore.heldQty).toBe(57);
    expect(mgBefore.heldQty).toBe(13);

    const parsed = parseAndValidateWorkbook(new TextEncoder().encode(SIPP_SALE_CSV));
    const history = parseHlWorkbook(sample);
    const out = analyseFromTransactions([...history, ...parsed.transactions]);
    const ul = out.results.find((r) => r.account === "SIPP" && r.stock === "Unilever plc")!;
    const mg = out.results.find(
      (r) => r.account === "SIPP" && r.stock === "The Magnum Ice Cream Company",
    )!;
    expect(ul.heldQty).toBe(0);
    expect(mg.heldQty).toBe(0);
    expect(ul.excludedProceeds ?? 0).toBe(0);
    expect(mg.excludedProceeds ?? 0).toBe(0);
    expect([...ul.warnings, ...mg.warnings].join(" ")).not.toMatch(
      /ShareSave|without a purchase/i,
    );
    expect(ul.realizedPnl).not.toBeCloseTo(ul.totalProceeds, 0);
    expect(mg.realizedPnl).not.toBeCloseTo(mg.totalProceeds, 0);
    expect(Math.abs(ul.realizedPnl)).toBeGreaterThan(1);
    expect(Math.abs(mg.realizedPnl)).toBeGreaterThan(1);
  });
});
