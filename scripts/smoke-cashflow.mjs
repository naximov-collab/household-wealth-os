/**
 * Scoped Playwright smoke for the cashflow calculator + forecast.
 * Requires `npm run dev` on :5173. Does not upload bank CSVs.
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
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push("console: " + msg.text());
});

async function bodyText() {
  return page.locator("body").innerText();
}

async function check(path, expectText) {
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 20000 });
  await page.waitForTimeout(700);
  const body = await bodyText();
  const missing = expectText.filter((t) => !body.includes(t));
  const ok = missing.length === 0;
  console.log(path + (ok ? " OK" : " MISS") + " | " + body.slice(0, 120).replace(/\n/g, " | "));
  if (!ok) console.log("  missing:", missing.join(", "));
  return ok;
}

await page.goto(base + "/settings", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
const demoBtn = page.getByRole("button", { name: "Demo", exact: true });
if ((await demoBtn.count()) > 0) {
  await demoBtn.click();
  await page.waitForTimeout(400);
}

const results = [];
results.push(
  await check("/cashflow", [
    "Calendar",
    "Year",
    "Month",
    "Day",
    "Historic",
    "Forecast",
    "Overall",
    "Add",
  ]),
);

const addBtn = page.locator("[data-cf-add]").first();
if ((await addBtn.count()) > 0) {
  await addBtn.click();
  await page.waitForTimeout(300);
  const modalBody = await bodyText();
  const modalOk =
    modalBody.includes("Add to forecast") && modalBody.includes("Income");
  console.log("add planned modal:", modalOk);
  results.push(modalOk);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
} else {
  console.log("add planned modal: no + control");
  results.push(false);
}

const croppedCards = await page.locator(".cf-h-scroll, .cf-month-card").count();
const cropOk = croppedCards === 0;
console.log("no cropped month cards:", cropOk);
results.push(cropOk);

const chart = page.locator(
  'svg[aria-label="Month net"], svg[aria-label="Overall savings"], svg[aria-label="Overall / Cash"]',
);
const chartOk = (await chart.count()) > 0;
console.log("chart present:", chartOk);
results.push(chartOk);

const mini = page.locator("[data-cf-month]:not([disabled])").first();
if ((await mini.count()) > 0) {
  await mini.click();
  await page.waitForSelector("[data-cf-day]", { timeout: 5000 });
  const monthOk = (await page.locator("[data-cf-day]").count()) > 0;
  console.log("year → month:", monthOk);
  results.push(monthOk);

  const nextMonth = page.getByRole("button", { name: "Next month" });
  const prevMonth = page.getByRole("button", { name: "Previous month" });
  if ((await nextMonth.count()) > 0) {
    const label = page.locator(".cf-month-step-label").last();
    const before = (await label.innerText()).trim();
    await nextMonth.click();
    await page.waitForTimeout(350);
    const after = (await label.innerText()).trim();
    const stepped = after.length > 0 && after !== before;
    console.log("month next:", stepped, before, "→", after);
    results.push(stepped);
    if ((await prevMonth.count()) > 0) {
      await prevMonth.click();
      await page.waitForTimeout(250);
    }
  } else {
    console.log("month next: no desktop control");
    results.push(false);
  }

  const dayCell = page.locator("[data-cf-day]").first();
  if ((await dayCell.count()) > 0) {
    await dayCell.click();
    await page.waitForTimeout(400);
    const pop = page.locator("[data-cf-day-pop]");
    const popBody = (await pop.count()) > 0 ? await pop.innerText() : "";
    const box = (await pop.count()) > 0 ? await pop.boundingBox() : null;
    const vp = page.viewportSize();
    const onScreen =
      !!box &&
      !!vp &&
      box.x >= -1 &&
      box.y >= -1 &&
      box.x + box.width <= vp.width + 1 &&
      box.y + box.height <= vp.height + 1;
    const dayOk =
      (await pop.count()) > 0 &&
      (popBody.includes("Historic") ||
        popBody.includes("Forecast") ||
        popBody.includes("Nothing moved")) &&
      onScreen;
    console.log("month → day pop:", dayOk, onScreen ? "on-screen" : "off-screen");
    results.push(dayOk);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  } else {
    console.log("month → day pop: no day cell");
    results.push(false);
  }
} else {
  console.log("year → month: no mini-month");
  results.push(false);
}

results.push(
  await check("/cashflow/forecast", [
    "Plan",
    "Regular income",
    "Emergency fund",
  ]),
);

await browser.close();
const failed = results.filter((r) => !r).length;
if (errors.length) {
  console.log("page errors:", errors.slice(0, 8).join(" | "));
}
if (failed || errors.length) {
  console.log("FAIL", { failed, errors: errors.length });
  process.exit(1);
}
console.log("cashflow smoke OK");
