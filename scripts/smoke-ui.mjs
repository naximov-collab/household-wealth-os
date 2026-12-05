/**
 * Browser smoke checks for Wealth OS UI.
 * Requires: `npm run dev` on :5173, and Playwright Chromium installed.
 *
 * Prefer running this (or equivalent browser checks) after UI changes —
 * unit tests alone do not prove layout/forms/nav work.
 */
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push("console: " + msg.text());
});

async function bodyText() {
  return page.locator("body").innerText();
}

async function check(path, expectText) {
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 20000 });
  await page.waitForTimeout(600);
  const body = await bodyText();
  const ok = expectText.every((t) => body.includes(t));
  console.log(
    path +
      (ok ? " OK" : " MISS") +
      " | " +
      body.slice(0, 100).replace(/\n/g, " | "),
  );
  if (!ok) {
    console.log(
      "  missing:",
      expectText.filter((t) => !body.includes(t)).join(", "),
    );
  }
  return ok;
}

const results = [];

// Prefer Demo so pages have content without Live data
await page.goto(base + "/settings", { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const demoBtn = page.getByRole("button", { name: "Demo", exact: true });
if ((await demoBtn.count()) > 0) {
  await demoBtn.click();
  await page.waitForTimeout(400);
}

results.push(
  await check("/crypto", ["Crypto", "Market value"]),
);

// Demo is read-only — switch Live to open form, or check demo list qty formatting
const addPos = page.getByRole("button", { name: /Add position/i });
if ((await addPos.count()) > 0) {
  await addPos.click();
  await page.waitForTimeout(400);
  const formText = await bodyText();
  const frac = formText.includes("Fractional") || formText.includes("0.078");
  console.log("crypto form fractional UX:", frac);
  results.push(frac);
  const qty = page.locator('input[placeholder*="0.078"]');
  if ((await qty.count()) > 0) {
    await qty.fill("0.078");
    const v = await qty.inputValue();
    console.log("qty field keeps 0.078:", v === "0.078", v);
    results.push(v === "0.078");
  } else {
    console.log("qty placeholder not found (maybe demo read-only)");
    results.push(false);
  }
} else {
  // Demo mode — list should still show Quantity labels
  const t = await bodyText();
  const hasQty = t.includes("Quantity") || t.includes("quantity");
  console.log("demo crypto list qty label:", hasQty);
  results.push(hasQty);
}

// Live mode for form test if Demo blocked add
await page.goto(base + "/settings", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
const liveBtn = page.getByRole("button", { name: "Live", exact: true });
if ((await liveBtn.count()) > 0) {
  await liveBtn.click();
  await page.waitForTimeout(400);
}

await page.goto(base + "/crypto", { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const addLive = page.getByRole("button", { name: /Add position/i });
if ((await addLive.count()) > 0) {
  await addLive.click();
  await page.waitForTimeout(400);
  const formText = await bodyText();
  console.log(
    "live crypto form:",
    formText.includes("Quantity"),
    formText.includes("0.078") || formText.includes("Fractional"),
  );
  results.push(formText.includes("Quantity"));
  const qty = page.locator('input[placeholder*="0.078"]');
  if ((await qty.count()) > 0) {
    await qty.fill("0.078");
    const v = await qty.inputValue();
    console.log("live qty input:", v);
    results.push(v === "0.078");
  }
}

results.push(await check("/transactions", ["Transactions"]));
results.push(await check("/private", ["Private"]));

await page.goto(base + "/private", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
const addHold = page.getByRole("button", { name: /Add holding/i });
if ((await addHold.count()) > 0) {
  await addHold.click();
  await page.waitForTimeout(400);
  const pt = await bodyText();
  const hasQty =
    pt.includes("Quantity (shares)") || pt.includes("Quantity");
  console.log("private form quantity:", hasQty);
  results.push(hasQty);
} else {
  // demo may show Shares on cards
  const pt = await bodyText();
  console.log("private list shares:", pt.includes("Shares"));
  results.push(pt.includes("Shares") || pt.includes("shares"));
}

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(
  "SUMMARY pass",
  results.length - failed,
  "/",
  results.length,
  "pageErrors",
  errors.length ? errors.slice(0, 3) : "none",
);
process.exit(failed ? 1 : 0);
