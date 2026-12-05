/**
 * Backtest CSV load + categorisation against real Expenses folder data:
 *  - Monzo Data Export CSV
 *  - Expense_Analysis.xlsx Transactions (ground truth from Grok analysis)
 *
 * Paths resolve relative to monorepo: Investments/Expenses
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  mapExternalCategory,
  parseBankCsv,
} from "../src/banking";
import {
  categoriseAll,
  categoriseDescription,
} from "../src/categoriseSpend";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx") as typeof import("xlsx");

const here = dirname(fileURLToPath(import.meta.url));
const expensesDir = join(here, "../../../../Expenses");
const monzoPath = join(
  expensesDir,
  "Monzo Data Export - CSV (Saturday, 18 July 2026).csv",
);
const analysisPath = join(expensesDir, "Expense_Analysis.xlsx");

const hasMonzo = existsSync(monzoPath);
const hasAnalysis = existsSync(analysisPath);

describe("backtest: Monzo CSV load", () => {
  it.skipIf(!hasMonzo)("parses all Monzo rows with merchant names", () => {
    const text = readFileSync(monzoPath, "utf8");
    const result = parseBankCsv(text, "monzo-test", "monzo.csv");
    expect(result.errors).toEqual([]);
    // 207 data rows; a few may skip if amount 0
    expect(result.transactions.length).toBeGreaterThan(180);
    // Must not be mostly "Flex" only — Name column preferred
    const flexOnly = result.transactions.filter(
      (t) => t.description === "Flex" || t.description.startsWith("Flex ·"),
    );
    expect(flexOnly.length).toBeLessThan(result.transactions.length * 0.15);
    // Sample merchants present
    const blob = result.transactions.map((t) => t.description).join(" | ");
    expect(blob.toLowerCase()).toMatch(/center parcs|tesco|amazon|google|eurotunnel/i);
  });

  it.skipIf(!hasMonzo)("keeps Monzo native categories when present", () => {
    const text = readFileSync(monzoPath, "utf8");
    const raw = parseBankCsv(text, "monzo-test");
    const withCat = categoriseAll(raw.transactions, { force: false });
    const categorised = withCat.filter((t) => t.category && t.category !== "Other");
    // Most Monzo rows have a Category column
    expect(categorised.length / withCat.length).toBeGreaterThan(0.85);
    // Groceries should appear
    expect(withCat.some((t) => t.category === "Groceries")).toBe(true);
    expect(withCat.some((t) => t.category === "Eating out")).toBe(true);
  });

  it.skipIf(!hasMonzo)("rule engine agrees often with Monzo when forced", () => {
    const text = readFileSync(monzoPath, "utf8");
    const raw = parseBankCsv(text, "monzo-test");
    // Monzo-native mapped
    const monzoMapped = raw.transactions.map((t) => ({
      ...t,
      monzo: mapExternalCategory(t.category) ?? t.category,
    }));
    // Our rules only (ignore monzo cat)
    let agree = 0;
    let comparable = 0;
    for (const t of monzoMapped) {
      if (!t.monzo || t.monzo === "Other" || t.monzo === "General") continue;
      const rule = categoriseDescription(t.description, t.amount).category;
      comparable++;
      if (rule === t.monzo) agree++;
      // Close family matches
      else if (
        (t.monzo === "Travel" && rule === "Travel") ||
        (t.monzo === "Entertainment" &&
          (rule === "Entertainment" || rule === "Subscriptions")) ||
        (t.monzo === "Utilities" && rule === "Utilities")
      ) {
        agree++;
      }
    }
    const rate = comparable > 0 ? agree / comparable : 0;
    // Keyword-only engine vs Monzo's own labels is intentionally modest:
    // production import prefers Monzo's Category column (force:false).
    expect(comparable).toBeGreaterThan(50);
    expect(rate).toBeGreaterThan(0.25);
  });
});

describe("backtest: Expense_Analysis.xlsx ground truth", () => {
  it.skipIf(!hasAnalysis)("loads 900+ transactions from analysis workbook", () => {
    const wb = XLSX.readFile(analysisPath);
    const sheet = wb.Sheets["Transactions"];
    expect(sheet).toBeTruthy();
    const rows = XLSX.utils.sheet_to_json(sheet, {
      defval: "",
    }) as Array<Record<string, unknown>>;
    expect(rows.length).toBeGreaterThan(800);
  });

  it.skipIf(!hasAnalysis)(
    "keyword engine vs analysis Category — agreement rate on outflows",
    () => {
      const wb = XLSX.readFile(analysisPath);
      const rows = XLSX.utils.sheet_to_json(wb.Sheets["Transactions"], {
        defval: "",
      }) as Array<Record<string, unknown>>;

      let comparable = 0;
      let exact = 0;
      let soft = 0;
      const confusion: Record<string, number> = {};

      for (const row of rows) {
        const desc = String(row["Description"] || row["Merchant"] || "");
        const moneyOut = Number(row["Money Out"] || 0);
        const moneyIn = Number(row["Money In"] || 0);
        const signed =
          Number(row["Amount (signed)"]) ||
          (moneyIn || 0) - Math.abs(moneyOut || 0);
        if (!desc || !Number.isFinite(signed) || signed === 0) continue;
        // Skip pure transfers in ground truth for "spend" agreement
        const truthRaw = String(row["Category"] || "");
        const truth = mapExternalCategory(truthRaw) ?? truthRaw;
        if (!truth || truth === "Transfers" || truthRaw === "Internal Transfers")
          continue;

        const pred = categoriseDescription(desc, signed).category;
        comparable++;
        if (pred === truth) {
          exact++;
          soft++;
        } else if (
          (truth === "Travel" && pred === "Travel") ||
          (truth === "Entertainment" &&
            (pred === "Entertainment" || pred === "Subscriptions")) ||
          (truth === "Utilities" && pred === "Utilities") ||
          (truth === "Shopping" && pred === "Shopping") ||
          (truth === "Income other" &&
            (pred === "Income other" || pred === "Salary")) ||
          (truth === "Salary" && pred === "Salary")
        ) {
          soft++;
        } else {
          const k = `${truth}→${pred}`;
          confusion[k] = (confusion[k] ?? 0) + 1;
        }
      }

      const exactRate = exact / comparable;
      const softRate = soft / comparable;
      // Report top confusions in assertion message if fail
      const top = Object.entries(confusion)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([k, v]) => `${k}:${v}`)
        .join(", ");

      expect(comparable, `n=${comparable} top confusions: ${top}`).toBeGreaterThan(
        200,
      );
      // Realistic floors against full NatWest+card history
      expect(exactRate, `exact=${exactRate.toFixed(3)} ${top}`).toBeGreaterThan(
        0.25,
      );
      expect(softRate, `soft=${softRate.toFixed(3)} ${top}`).toBeGreaterThan(0.3);
    },
  );
});
