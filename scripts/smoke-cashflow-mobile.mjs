/**
 * Narrow-viewport smoke for Calendar toolbar + Add to forecast repeat options.
 * Requires `npm run dev` on :5173.
 */
import { chromium } from "playwright";

const base = "http://localhost:5173";
const browser = await chromium.launch({
  headless: true,
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(base + "/settings", { waitUntil: "networkidle" });
const demo = page.getByRole("button", { name: "Demo", exact: true });
if ((await demo.count()) > 0) {
  await demo.click();
  await page.waitForTimeout(400);
}

await page.goto(base + "/cashflow", { waitUntil: "networkidle" });
await page.waitForTimeout(800);

const monthTab = page.getByRole("tab", { name: "Month" });
await monthTab.click();
await page.waitForTimeout(900);

const tabs = await page.locator(".cf-zoom-tab").allTextContents();
const monthText = (await monthTab.innerText()).trim();
const monthClipped =
  monthText.includes("…") ||
  monthText.includes("...") ||
  monthText === "Mont" ||
  !/^Month$/i.test(monthText);

const toolbar = page.locator(".cf-cal-toolbar").first();
const overflow = await toolbar.evaluate((el) => {
  let node = el;
  while (node && node !== document.body) {
    if (node.scrollWidth > node.clientWidth + 2) {
      return {
        overflow: true,
        scrollWidth: node.scrollWidth,
        clientWidth: node.clientWidth,
        className: String(node.className).slice(0, 100),
      };
    }
    node = node.parentElement;
  }
  return { overflow: false };
});

const tabRight = await monthTab.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const card = el.closest(".mb-5, [class*='rounded']") ?? el.parentElement;
  const cr = card.getBoundingClientRect();
  return { tabRight: r.right, cardRight: cr.right, beyond: r.right > cr.right + 1 };
});

await page.locator("[data-cf-add]").first().click();
await page.waitForTimeout(300);
const body = await page.locator("body").innerText();
const hasMonthly = body.includes("Every month");
const hasOnce = body.includes("Once");
const hasYear = body.includes("Every year");
await page.keyboard.press("Escape");

const ok =
  errors.length === 0 &&
  !overflow.overflow &&
  !monthClipped &&
  !tabRight.beyond &&
  tabs.includes("Month") &&
  hasMonthly &&
  hasOnce &&
  hasYear;

console.log(
  JSON.stringify(
    {
      tabs,
      monthText,
      monthClipped,
      overflow,
      tabRight,
      hasMonthly,
      hasOnce,
      hasYear,
      errors,
      ok,
    },
    null,
    2,
  ),
);

await browser.close();
if (!ok) process.exit(1);
console.log("mobile cashflow smoke OK");
