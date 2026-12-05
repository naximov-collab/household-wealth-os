/**
 * Smoke: add monthly forecast plan, edit on Forecast page, delete from Calendar.
 * Requires dev server on :5173. Live mode.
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

async function liveMode() {
  await page.goto(`${base}/settings`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(400);
  const live = page.getByRole("button", { name: "Live", exact: true });
  if ((await live.count()) > 0) {
    await live.click();
    await page.waitForTimeout(400);
  }
}

const label = `Smoke rent ${Date.now().toString(36)}`;

await liveMode();
await page.goto(`${base}/cashflow`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(600);

await page.locator("[data-cf-add]").first().click();
await page.waitForTimeout(300);
const dialog = page.getByRole("dialog");
await dialog.getByPlaceholder("Holiday").fill(label);
await dialog.locator('input[type="number"]').fill("1000");
const d = new Date();
d.setMonth(d.getMonth() + 1);
const start = d.toISOString().slice(0, 10);
await dialog.locator('input[type="date"]').fill(start);
await dialog.locator("select").selectOption("monthly");
await dialog.getByRole("button", { name: "Add to forecast" }).click();
await page.waitForTimeout(800);

await page.goto(`${base}/cashflow/forecast`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(600);
const row = page.locator("li", { hasText: label });
if ((await row.count()) === 0) {
  console.log("FAIL: plan not on forecast page");
  await browser.close();
  process.exit(1);
}
await row.getByRole("button", { name: "Edit" }).click();
await page.waitForTimeout(400);
await page
  .locator("section")
  .filter({ hasText: "Edit forecast item" })
  .getByLabel("Amount £")
  .fill("1100");
await page.getByRole("button", { name: "Save changes" }).click();
await page.waitForTimeout(600);

await page.goto(`${base}/cashflow`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(800);
const ym = start.slice(0, 7);
const miniMonth = page.locator(`[data-cf-month="${ym}"]`).first();
if ((await miniMonth.count()) > 0) {
  await miniMonth.click();
  await page.waitForTimeout(500);
} else {
  const monthBtn = page.getByRole("button", { name: "Month" });
  if ((await monthBtn.count()) > 0) await monthBtn.click();
  await page.waitForTimeout(500);
}
await page.waitForSelector("[data-cf-day]", { timeout: 15000 });
const dayNum = Number(start.slice(8, 10));
let day = page.locator("[data-cf-day]").filter({ hasText: String(dayNum) }).first();
if ((await day.count()) === 0) day = page.locator("[data-cf-day]").first();
await day.click();
await page.waitForTimeout(500);

const del =
  (await page.locator("[data-cf-day-pop] button", { hasText: "Delete" }).count()) > 0
    ? page.locator("[data-cf-day-pop] button", { hasText: "Delete" }).first()
    : page.getByRole("button", { name: "Delete" }).first();
const hasDel = (await del.count()) > 0;
console.log("calendar forecast Delete control:", hasDel);
if (hasDel) {
  await del.click();
  await page.waitForTimeout(700);
}

await page.goto(`${base}/cashflow/forecast`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(500);
const row2 = page.locator("li", { hasText: label });
if ((await row2.count()) > 0) {
  await row2.getByRole("button", { name: "Delete" }).click();
  await page.waitForTimeout(600);
}
const gone = (await page.locator("li", { hasText: label }).count()) === 0;
console.log("forecast edit/delete smoke:", { hasDel, gone, errors: errors.length });
await browser.close();
if (!gone || errors.length || !hasDel) process.exit(1);
console.log("OK");
