/**
 * Smoke: Categories & transactions shows spend-over-time charts.
 * Needs Vite on :5173 and Playwright Chromium.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = "http://localhost:5173";
const out = "/opt/cursor/artifacts";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(base + "/cashflow/history", { waitUntil: "networkidle", timeout: 30000 });

await page.evaluate(() => {
  localStorage.setItem("wealth-os-data-mode", "live");
  const now = new Date().toISOString();
  const banking = {
    accounts: [
      {
        id: "acc-1",
        label: "Current",
        institution: "Test",
        type: "current",
        person: "household",
        balance: 1000,
        includeInCashBuffer: true,
        asOf: "2026-09-01",
        source: "manual",
      },
    ],
    transactions: [
      { id: "t1", accountId: "acc-1", date: "2026-06-05", description: "TESCO", amount: -90, category: "Groceries" },
      { id: "t2", accountId: "acc-1", date: "2026-06-12", description: "NETFLIX", amount: -10, category: "Subscriptions" },
      { id: "t3", accountId: "acc-1", date: "2026-07-05", description: "TESCO", amount: -110, category: "Groceries" },
      { id: "t4", accountId: "acc-1", date: "2026-07-12", description: "NETFLIX", amount: -10, category: "Subscriptions" },
      { id: "t5", accountId: "acc-1", date: "2026-07-18", description: "UBER", amount: -22, category: "Transport" },
      { id: "t6", accountId: "acc-1", date: "2026-08-05", description: "TESCO", amount: -95, category: "Groceries" },
      { id: "t7", accountId: "acc-1", date: "2026-08-12", description: "NETFLIX", amount: -10, category: "Subscriptions" },
      { id: "t8", accountId: "acc-1", date: "2026-08-20", description: "SHELL", amount: -40, category: "Transport" },
      { id: "t9", accountId: "acc-1", date: "2026-06-01", description: "SALARY", amount: 3000, category: "Salary" },
      { id: "t10", accountId: "acc-1", date: "2026-07-01", description: "SALARY", amount: 3000, category: "Salary" },
      { id: "t11", accountId: "acc-1", date: "2026-08-01", description: "SALARY", amount: 3000, category: "Salary" },
    ],
    version: 1,
    updatedAt: now,
  };
  localStorage.setItem("wealth-os-banking-v1", JSON.stringify(banking));
});

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1200);

const body = await page.locator("body").innerText();
const hasTitle = body.includes("Spending by category over time");
const hasMix = body.includes("Mix each month");
const hasGroceries = body.includes("Groceries");
const chartSvg = await page.locator('svg[aria-label="Category spend over months"]').count();

console.log("chart title:", hasTitle ? "OK" : "MISS");
console.log("month mix:", hasMix ? "OK" : "MISS");
console.log("groceries chip:", hasGroceries ? "OK" : "MISS");
console.log("chart svg:", chartSvg > 0 ? "OK" : "MISS");

await page.screenshot({ path: `${out}/category-spend-charts.png`, fullPage: true });

const chip = page.getByRole("button", { name: "Focus Groceries" });
if (await chip.count()) {
  await chip.click();
  await page.waitForTimeout(400);
  const after = await page.locator("body").innerText();
  const focused =
    after.includes("Groceries") &&
    (after.includes("vs prior month") || after.includes("highlighted"));
  console.log("focus groceries:", focused ? "OK" : "MISS");
  await page.screenshot({ path: `${out}/category-spend-focused.png`, fullPage: true });
} else {
  console.log("focus groceries: MISS (no chip)");
}

if (errors.length) console.log("page errors:", errors.join(" | "));

const ok = hasTitle && hasMix && hasGroceries && chartSvg > 0 && errors.length === 0;
console.log(ok ? "SMOKE PASS" : "SMOKE FAIL");
await browser.close();
process.exit(ok ? 0 : 1);
