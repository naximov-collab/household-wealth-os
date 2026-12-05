/**
 * Smoke: independent By ticker toggles + company-name labels on Markets/Performance.
 */
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

async function go(path) {
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 25000 });
  await page.waitForTimeout(900);
}

const results = [];

await go("/performance");
let body = await page.locator("body").innerText();
const nTicker = await page
  .getByRole("button", { name: "By ticker", exact: true })
  .count();
const nAcct = await page
  .getByRole("button", { name: "By account", exact: true })
  .count();
console.log("Performance By ticker/account buttons:", nTicker, nAcct);
results.push(nTicker === 2 && nAcct === 2);
results.push(body.includes("Contribution"));
results.push(body.includes("Allocation by holding"));
// No page-level shared toggle bar (only card headers)
const pageLevelOnly = body.includes("Group all charts");
results.push(!pageLevelOnly);

if (nTicker >= 2) {
  // Toggle contribution only
  await page.getByRole("button", { name: "By ticker", exact: true }).nth(0).click();
  await page.waitForTimeout(500);
  body = await page.locator("body").innerText();
  const contribCombined = body.includes("companies combined");
  // Second card meta should still say "per line" until toggled
  const allocStillPerLine = body.includes("per line");
  console.log("after contrib By ticker: combined=", contribCombined, "alloc per line=", allocStillPerLine);
  results.push(contribCombined);
  results.push(allocStillPerLine);

  // Toggle allocation
  await page.getByRole("button", { name: "By ticker", exact: true }).nth(1).click();
  await page.waitForTimeout(500);
  body = await page.locator("body").innerText();
  console.log(
    "after alloc By ticker: open market value · companies combined=",
    body.includes("Open market value · companies combined") ||
      body.includes("companies combined"),
  );
  // Prefer company names over bare Yahoo tickers for known demo/live stocks
  const companyish =
    /Tesla|Apple|Microsoft|Amazon|NVIDIA|Alphabet|Google|Shell|AstraZeneca|Unilever|Rolls-Royce|BP\b/i.test(
      body,
    );
  console.log("company-name labels present:", companyish);
  results.push(companyish);
}

await go("/markets");
body = await page.locator("body").innerText();
const ot = await page
  .getByRole("button", { name: "By ticker", exact: true })
  .count();
console.log("Markets By ticker buttons:", ot);
// Allocation + Contribution + Largest holdings = 3
results.push(ot === 3);
results.push(body.includes("Allocation") || body.includes("Largest open holdings"));

if (ot >= 1) {
  await page.getByRole("button", { name: "By ticker", exact: true }).nth(0).click();
  await page.waitForTimeout(400);
  body = await page.locator("body").innerText();
  const combined =
    body.includes("Companies combined") || body.includes("companies combined");
  console.log("Markets after alloc By ticker combined:", combined);
  results.push(combined);
}

console.log("pageerrors:", errors.length ? errors.join(" | ") : "none");
results.push(errors.length === 0);

const ok = results.every(Boolean);
console.log("results", results, ok ? "PASS" : "FAIL");
await browser.close();
process.exit(ok ? 0 : 1);
