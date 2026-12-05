/**
 * Scoped smoke: Markets Insights + Coach card + nav child.
 * Requires: npm run dev on :5173. Demo mode. No HL uploads.
 */
import { pathToFileURL } from "node:url";

const pwSpec = process.env.PLAYWRIGHT_PKG
  ? pathToFileURL(process.env.PLAYWRIGHT_PKG).href
  : "playwright";
const { chromium } = await import(pwSpec);

const base = "http://localhost:5173";
const browser = await chromium.launch({
  headless: true,
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

async function bodyText() {
  return page.locator("body").innerText();
}

await page.goto(base + "/settings", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
const demoBtn = page.getByRole("button", { name: "Demo", exact: true });
if ((await demoBtn.count()) > 0) await demoBtn.click();
await page.waitForTimeout(300);

const results = [];

await page.goto(base + "/markets/insights", {
  waitUntil: "networkidle",
  timeout: 20000,
});
await page.waitForTimeout(800);
const insights = await bodyText();
const sections = [
  "Vs the benchmark",
  "Concentration",
  "Helper vs drag",
  "PAD caution",
  "Thesis",
  "Closed names",
  "Sold then ran",
  "Dead money",
  "Timing from your fills",
  "This month",
  "Watchlist",
  "Tax insights when Tax is filled",
];
const missing = sections.filter((s) => !insights.includes(s));
console.log(
  "/markets/insights",
  missing.length ? "MISS " + missing.join(", ") : "OK",
);
results.push(missing.length === 0);

const nav = await page.locator("nav, aside").innerText().catch(() => insights);
const navOk = nav.includes("Insights") && nav.includes("Portfolio");
console.log("nav Insights child:", navOk);
results.push(navOk);

await page.goto(base + "/coach", { waitUntil: "networkidle", timeout: 20000 });
await page.waitForTimeout(1200);
const coach = await bodyText();
const coachOk =
  coach.includes("Insights") &&
  (coach.includes("concentration") || coach.includes("Concentration"));
console.log("/coach card:", coachOk ? "OK" : "MISS");
results.push(coachOk);

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(
  "SUMMARY pass",
  results.length - failed,
  "/",
  results.length,
  "pageErrors",
  errors.length ? errors.slice(0, 2) : "none",
);
process.exit(failed || errors.length ? 1 : 0);
