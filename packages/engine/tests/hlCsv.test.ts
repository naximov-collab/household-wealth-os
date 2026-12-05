import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  analyseHlWorkbookValidated,
  hasBlockingErrors,
  parseAndValidateWorkbook,
  validateUploadFile,
} from "../src/index.js";

/** Sanitized HL website "Portfolio Summary" CSV (same columns as the live export). */
const SAMPLE_CSV = `Portfolio Summary
Client Name:,Mr Test
Client Number:,0000000
Valuation as at,17-08-2026 16:17

Trade date,Settle date,Reference,Description,Unit cost (p),Quantity,Value (£)
"13/08/2026","14/08/2026","B460617664","SpaceX USD0.001 A 9 @  10419.9659","10419.9659","9.000000","-954.03"
"13/08/2026","13/08/2026","FPC","HL ISA Receipt Pay By Bank","n/a","n/a","1000.00"
"10/08/2026","10/08/2026","Transfer","Transfer from Income Account ","n/a","n/a","7.64"
"09/08/2026","09/08/2026","INTEREST","Interest From 10/07/2026 TO 09/08/2026","n/a","n/a","3.65"
"06/08/2026","07/08/2026","B451362614","SpaceX USD0.001 A 46 @  8105.9399","8105.9399","46.000000","-3772.59"
"03/07/2026","03/07/2026","MANAGE FEE","HL Stocks & Shares ISA To A/C 01C0000000000","n/a","n/a","-12.50"
"12/06/2026","16/06/2026","B410595864","SpaceX USD0.001 A 180 @  12515.64","12515.64","180.000000","-22696.74"
"12/06/2026","12/06/2026","NSPCXIPOIP","SpaceX IPO","n/a","n/a","-1207.83"
`;

const SIPP_CSV = `Portfolio Summary
Valuation as at,17-08-2026 16:17

Trade date,Settle date,Reference,Description,Unit cost (p),Quantity,Value (£)
"10/08/2026","11/08/2026","B111111111","Tesla Inc 1 @  20000","20000","1.000000","-200.00"
"01/08/2026","01/08/2026","MANAGE FEE","HL SIPP To A/C 99","n/a","n/a","-5.00"
`;

function csvBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe("HL portfolio-summary CSV", () => {
  it("accepts a .csv upload that is not an Excel workbook", () => {
    const bytes = csvBytes(SAMPLE_CSV);
    const issues = validateUploadFile(
      { name: "portfolio-summary(31).csv", size: bytes.length, type: "text/csv" },
      bytes,
    );
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("still rejects a PDF even when bytes look like text", () => {
    const bytes = csvBytes(SAMPLE_CSV);
    const issues = validateUploadFile(
      { name: "notes.pdf", size: bytes.length },
      bytes,
    );
    expect(issues.some((i) => i.code === "FILE_EXT" && i.severity === "error")).toBe(
      true,
    );
  });

  it("parses trades, cash lines, UK dates, and ISA from the fee line", () => {
    const parsed = parseAndValidateWorkbook(csvBytes(SAMPLE_CSV));
    expect(hasBlockingErrors(parsed.issues)).toBe(false);
    expect(parsed.stats.isaRows).toBe(8);
    expect(parsed.stats.sippRows).toBe(0);
    expect(parsed.stats.tradeRows).toBe(3);

    const buy = parsed.transactions.find((t) => t.reference === "B460617664");
    expect(buy).toMatchObject({
      account: "ISA",
      tradeDate: "2026-08-13",
      settleDate: "2026-08-14",
      quantity: 9,
      unitCostP: 10419.9659,
      valueGbp: -954.03,
    });

    const ipo = parsed.transactions.find((t) => t.reference === "NSPCXIPOIP");
    expect(ipo?.valueGbp).toBe(-1207.83);
    expect(ipo?.tradeDate).toBe("2026-06-12");
  });

  it("tags SIPP when the statement is a SIPP export", () => {
    const parsed = parseAndValidateWorkbook(csvBytes(SIPP_CSV));
    expect(hasBlockingErrors(parsed.issues)).toBe(false);
    expect(parsed.stats.sippRows).toBe(2);
    expect(parsed.transactions.every((t) => t.account === "SIPP")).toBe(true);
  });

  it("does not assume ISA when the file never names an account", () => {
    const quiet = SIPP_CSV.replace("HL SIPP To A/C 99", "HL Fee To A/C 99");
    const blocked = parseAndValidateWorkbook(csvBytes(quiet));
    expect(hasBlockingErrors(blocked.issues)).toBe(true);
    expect(blocked.issues.some((i) => i.code === "ACCOUNT_UNCONFIRMED")).toBe(true);
    expect(blocked.transactions).toEqual([]);

    const confirmed = parseAndValidateWorkbook(csvBytes(quiet), { csvAccount: "SIPP" });
    expect(hasBlockingErrors(confirmed.issues)).toBe(false);
    expect(confirmed.transactions.every((t) => t.account === "SIPP")).toBe(true);
    expect(confirmed.issues.some((i) => i.code === "ACCOUNT_CONFIRMED")).toBe(true);
    expect(confirmed.stats.sippRows).toBe(2);
    expect(confirmed.stats.isaRows).toBe(0);
  });

  it("rejects a CSV that is not an HL activity table", () => {
    const parsed = parseAndValidateWorkbook(
      csvBytes("Date,Description,Amount\n01/01/2026,Coffee,-3.50\n"),
    );
    expect(hasBlockingErrors(parsed.issues)).toBe(true);
    expect(
      parsed.issues.some((i) => i.code === "HEADER_NOT_FOUND" || i.code === "NO_TRANSACTIONS"),
    ).toBe(true);
  });

  it("parses the household Downloads sample when present", () => {
    const livePath = "C:/Users/Alex/Downloads/portfolio-summary(31).csv";
    if (!existsSync(livePath)) return;
    const bytes = new Uint8Array(readFileSync(livePath));
    const result = analyseHlWorkbookValidated(bytes, {
      fileMeta: {
        name: "portfolio-summary(31).csv",
        size: bytes.length,
        type: "text/csv",
      },
    });
    expect(hasBlockingErrors(result.issues)).toBe(false);
    expect(result.stats?.tradeRows).toBeGreaterThan(0);
    const spacex = result.output?.results.find(
      (r) => r.stock === "SpaceX" && r.account === "ISA",
    );
    expect(spacex?.heldQty).toBeGreaterThan(0);
  });

  it("falls back to a cost-only charge with a warning when an IPO payment is not whole shares", () => {
    const odd = SAMPLE_CSV.replace("-1207.83", "-1250.00");
    const result = analyseHlWorkbookValidated(csvBytes(odd), {
      fileMeta: { name: "portfolio-summary(31).csv", size: odd.length, type: "text/csv" },
    });
    const spacex = result.output?.results.find((r) => r.stock === "SpaceX" && r.account === "ISA");
    expect(spacex?.heldQty).toBe(235);
    expect(spacex?.heldCost).toBeCloseTo(22696.74 + 3772.59 + 954.03 + 1250, 2);
    expect(spacex?.warnings.some((w) => w.includes("check the share count"))).toBe(true);
  });

  it("runs the engine on a CSV upload and books SpaceX buys", () => {
    const result = analyseHlWorkbookValidated(csvBytes(SAMPLE_CSV), {
      fileMeta: {
        name: "portfolio-summary(31).csv",
        size: SAMPLE_CSV.length,
        type: "text/csv",
      },
    });
    expect(hasBlockingErrors(result.issues)).toBe(false);
    expect(result.output).toBeTruthy();
    const spacex = result.output?.results.find(
      (r) => r.stock === "SpaceX" && r.account === "ISA",
    );
    // 180 + 46 + 9 bought on market, plus 12 IPO-allocation shares the
    // "SpaceX IPO" debit paid for (£1,207.83 at £100.65).
    expect(spacex?.buysQty).toBe(247);
    expect(spacex?.heldQty).toBe(247);
    expect(spacex?.heldCost).toBeCloseTo(28631.19, 2);
    expect(spacex?.warnings).toEqual([]);
    const ipoLot = spacex?.openLots.find((l) => l.reference === "NSPCXIPOIP");
    expect(ipoLot).toMatchObject({ acquiredOn: "2026-06-12", qty: 12 });
    expect(ipoLot?.costGbp).toBeCloseTo(1207.83, 2);
  });
});
