/**
 * Smoke: Settings → Spend categories rename / merge / delete with txn remapping.
 * Requires Vite on :5173 and Playwright Chromium.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = "http://localhost:5173";
const outDir = "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(base + "/settings/categories", {
  waitUntil: "networkidle",
  timeout: 30000,
});

// Ensure Live mode + seed a custom category pair and matching bank txns.
await page.evaluate(() => {
  localStorage.setItem("wealth-os-data-mode", "live");
  const catKey = "wealth-os-categories-v1";
  const bankKey = "wealth-os-banking-v1";
  const book = {
    custom: [
      {
        id: "c-dup-a",
        name: "Kids Dup A",
        kindOut: "discretionary",
        kindIn: "income",
        keywords: ["soft play"],
        builtin: false,
      },
      {
        id: "c-dup-b",
        name: "Kids Dup B",
        kindOut: "discretionary",
        kindIn: "income",
        keywords: ["scouts"],
        builtin: false,
      },
    ],
    builtinKeywordOverrides: {},
    learned: [
      {
        id: "lr-1",
        category: "Kids Dup A",
        mode: "keyword",
        pattern: "creche",
        kindOut: "discretionary",
        kindIn: "income",
        createdAt: new Date().toISOString(),
      },
    ],
  };
  const banking = {
    accounts: [
      {
        id: "acc-1",
        label: "Test Current",
        institution: "Test",
        type: "current",
        person: "household",
        balance: 100,
        includeInCashBuffer: true,
        asOf: "2026-09-01",
        source: "manual",
      },
    ],
    transactions: [
      {
        id: "t1",
        accountId: "acc-1",
        date: "2026-08-01",
        description: "SOFT PLAY CENTRE",
        amount: -25,
        category: "Kids Dup A",
      },
      {
        id: "t2",
        accountId: "acc-1",
        date: "2026-08-02",
        description: "SCOUTS WEEKLY",
        amount: -10,
        category: "Kids Dup B",
      },
      {
        id: "t3",
        accountId: "acc-1",
        date: "2026-08-03",
        description: "ORPHAN SHOP",
        amount: -5,
        category: "Typo Cat",
      },
    ],
  };
  localStorage.setItem(catKey, JSON.stringify({ ...book, version: 1, updatedAt: new Date().toISOString() }));
  localStorage.setItem(bankKey, JSON.stringify({ ...banking, version: 1, updatedAt: new Date().toISOString() }));
});

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(800);

const body = await page.locator("body").innerText();
const hasA = body.includes("Kids Dup A");
const hasB = body.includes("Kids Dup B");
const hasOrphan = body.includes("Typo Cat") || body.includes("Stray names");
console.log("seeded customs:", hasA && hasB ? "OK" : "MISS");
console.log("orphan section:", hasOrphan ? "OK" : "MISS (may need bag shape)");

await page.screenshot({
  path: `${outDir}/categories-seeded.png`,
  fullPage: true,
});

// Merge A into B
await page.getByRole("button", { name: "Merge Kids Dup A" }).click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Merge category" }).click();
await page.waitForTimeout(600);

const afterMerge = await page.locator("body").innerText();
const customAfterMerge = await page.evaluate(() => {
  const raw = localStorage.getItem("wealth-os-categories-v1");
  const parsed = JSON.parse(raw);
  return (parsed.custom ?? []).map((c) => c.name);
});
const mergedAway = !customAfterMerge.includes("Kids Dup A");
const keptB = customAfterMerge.includes("Kids Dup B");
const mergeMsg = afterMerge.includes("Merged");
console.log("customs after merge:", JSON.stringify(customAfterMerge));
console.log("merge removed A:", mergedAway ? "OK" : "MISS");
console.log("merge kept B:", keptB ? "OK" : "MISS");
console.log("merge status:", mergeMsg ? "OK" : "MISS");

await page.screenshot({
  path: `${outDir}/categories-after-merge.png`,
  fullPage: true,
});

// Verify txn remapped in storage
const remapped = await page.evaluate(() => {
  const raw = localStorage.getItem("wealth-os-banking-v1");
  const parsed = JSON.parse(raw);
  const txns = parsed.transactions ?? [];
  return {
    cats: txns.map((t) => t.category),
    aCount: txns.filter((t) => t.category === "Kids Dup A").length,
    bCount: txns.filter((t) => t.category === "Kids Dup B").length,
  };
});
console.log("txn categories after merge:", JSON.stringify(remapped));
const txnOk = remapped.aCount === 0 && remapped.bCount >= 2;
console.log("txn remapped:", txnOk ? "OK" : "MISS");

// Delete B → Other
await page.getByRole("button", { name: "Delete Kids Dup B" }).click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Delete category" }).click();
await page.waitForTimeout(600);

const afterDelete = await page.locator("body").innerText();
const customAfterDelete = await page.evaluate(() => {
  const raw = localStorage.getItem("wealth-os-categories-v1");
  const parsed = JSON.parse(raw);
  return (parsed.custom ?? []).map((c) => c.name);
});
const deleted = !customAfterDelete.includes("Kids Dup B");
console.log("customs after delete:", JSON.stringify(customAfterDelete));
console.log("delete removed B:", deleted ? "OK" : "MISS");
console.log("delete status:", afterDelete.includes("Deleted") ? "OK" : "MISS");

await page.screenshot({
  path: `${outDir}/categories-after-delete.png`,
  fullPage: true,
});

const afterDelTx = await page.evaluate(() => {
  const raw = localStorage.getItem("wealth-os-banking-v1");
  const parsed = JSON.parse(raw);
  const txns = parsed.transactions ?? [];
  return txns.map((t) => t.category);
});
console.log("txn categories after delete:", JSON.stringify(afterDelTx));
const delTxnOk = afterDelTx.every(
  (c) => c !== "Kids Dup A" && c !== "Kids Dup B",
);
console.log("delete remapped txns:", delTxnOk ? "OK" : "MISS");

if (errors.length) {
  console.log("page errors:", errors.join(" | "));
}

const ok =
  hasA &&
  hasB &&
  mergedAway &&
  keptB &&
  txnOk &&
  deleted &&
  delTxnOk &&
  errors.length === 0;
console.log(ok ? "SMOKE PASS" : "SMOKE FAIL");
await browser.close();
process.exit(ok ? 0 : 1);
