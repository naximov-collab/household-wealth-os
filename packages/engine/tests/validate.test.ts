import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  analyseHlWorkbook,
  hasBlockingErrors,
  parseAndValidateWorkbook,
  validateUploadFile,
} from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const samplePath = join(here, "../../../data/samples/Demo.xlsx");

describe("upload validation", () => {
  const sample = readFileSync(samplePath);

  it("accepts valid HL xlsx sample", () => {
    const issues = validateUploadFile(
      { name: "Demo.xlsx", size: sample.length, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      new Uint8Array(sample),
    );
    expect(hasBlockingErrors(issues)).toBe(false);
  });

  it("rejects wrong extension", () => {
    const issues = validateUploadFile(
      { name: "notes.pdf", size: sample.length },
      new Uint8Array(sample),
    );
    expect(issues.some((i) => i.code === "FILE_EXT" && i.severity === "error")).toBe(
      true,
    );
  });

  it("rejects empty file", () => {
    const issues = validateUploadFile(
      { name: "empty.xlsx", size: 0 },
      new Uint8Array(),
    );
    expect(issues.some((i) => i.code === "FILE_EMPTY")).toBe(true);
  });

  it("rejects non-excel magic bytes", () => {
    const fake = new TextEncoder().encode("this is not excel");
    const issues = validateUploadFile(
      { name: "fake.xlsx", size: fake.length },
      fake,
    );
    expect(issues.some((i) => i.code === "FILE_MAGIC")).toBe(true);
  });

  it("parses sample workbook and finds ISA/SIPP rows", () => {
    const parsed = parseAndValidateWorkbook(new Uint8Array(sample));
    expect(hasBlockingErrors(parsed.issues)).toBe(false);
    expect(parsed.stats.isaRows).toBeGreaterThan(0);
    expect(parsed.stats.sippRows).toBeGreaterThan(0);
    expect(parsed.stats.tradeRows).toBeGreaterThan(0);
    expect(parsed.transactions.length).toBeGreaterThan(10);
  });

  it("golden P&L still matches via analyseHlWorkbook", () => {
    const out = analyseHlWorkbook(sample);
    expect(out.summary.totalRealizedPnl).toBeCloseTo(4020.66, 2);
    expect(out.summary.openPositions).toBe(9);
  });
});
