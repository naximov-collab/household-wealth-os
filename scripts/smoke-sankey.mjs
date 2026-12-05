/**
 * Desktop Playwright smoke for Categories Monthly flow (Sankey fold).
 * Requires `npm run dev` on :5173. Does not write Live bags after the run
 * if it can stay in Demo — switches to Demo first.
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

function fail(msg) {
  console.error("FAIL", msg);
  return false;
}

await page.goto(base + "/settings", { waitUntil: "networkidle", timeout: 20000 });
await page.waitForTimeout(400);
const demoBtn = page.getByRole("button", { name: "Demo", exact: true });
if ((await demoBtn.count()) > 0) {
  await demoBtn.click();
  await page.waitForTimeout(300);
}

await page.goto(base + "/cashflow/history?view=flow", {
  waitUntil: "networkidle",
  timeout: 20000,
});
await page.waitForTimeout(800);

const results = [];
const body = await page.locator("body").innerText();
const hasTitle =
  body.includes("Monthly flow") && body.includes("Alex") && body.includes("Sam");
console.log("copy:", hasTitle ? "OK" : "MISS");
results.push(hasTitle);

const chart = page.locator("[data-sankey-chart]");
const ready = await page.locator("[data-sankey-ready='1']").count();
const links = Number(await page.locator("[data-sankey-ready]").getAttribute("data-sankey-links"));
const paths = await page.locator("[data-sankey-link]").count();
const nan = await page.locator("[data-sankey-chart]").evaluate((el) =>
  (el.innerHTML || "").includes("NaN"),
);
const cashNode = await page.locator('[data-sankey-node="src-cash"], [data-sankey-node="cash-pot"]').count();
const jointNode = await page.locator('[data-sankey-node="joint"]').count();
const chartOk =
  (await chart.count()) === 1 &&
  ready === 1 &&
  links > 12 &&
  paths === links &&
  !nan &&
  cashNode >= 1 &&
  jointNode === 1;
console.log("chart:", chartOk, "links", links, "paths", paths, "nan", nan);
results.push(chartOk);

const expenseId =
  (await page.locator('[data-sankey-amount="exp-alex-rent"]').count()) > 0
    ? "exp-alex-rent"
    : "exp-alex-loan";
const expense = page.locator(`[data-sankey-amount="${expenseId}"]`);
const leftoverBefore = await page.locator('[data-sankey-leftover="joint"]').getAttribute("data-value");
const linkSel = `[data-sankey-link="joint>${expenseId}"]`;
const loanLinkBefore = await page.locator(linkSel).getAttribute("data-value");
if ((await expense.count()) === 0) {
  results.push(fail("expense input missing"));
} else {
  const beforeAmt = Number(await expense.inputValue());
  await expense.fill(String(beforeAmt + 1000));
  await expense.blur();
  await page.waitForTimeout(500);
  const leftoverAfter = await page.locator('[data-sankey-leftover="joint"]').getAttribute("data-value");
  const loanLinkAfter = await page.locator(linkSel).getAttribute("data-value");
  const leftoverOk =
    leftoverBefore != null &&
    leftoverAfter != null &&
    Number(leftoverAfter) < Number(leftoverBefore) - 900;
  const widthOk =
    loanLinkBefore != null &&
    loanLinkAfter != null &&
    Number(loanLinkAfter) > Number(loanLinkBefore) + 900;
  console.log(
    "edit leftover",
    leftoverBefore,
    "→",
    leftoverAfter,
    leftoverOk,
    "link",
    loanLinkBefore,
    "→",
    loanLinkAfter,
    widthOk,
  );
  results.push(leftoverOk && widthOk);

  await expense.fill(String(beforeAmt));
  await expense.blur();
  await page.waitForTimeout(400);
}

await page.emulateMedia({ reducedMotion: "reduce" });
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(400);
const still = await page.locator("[data-sankey-ready='1']").count();
const stillLinks = await page.locator("[data-sankey-link]").count();
const reduceOk = still === 1 && stillLinks > 8;
console.log("reduced-motion:", reduceOk, "links", stillLinks);
results.push(reduceOk);

const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
await phone.goto(base + "/sankey", { waitUntil: "networkidle" });
await phone.waitForTimeout(400);
const phoneText = await phone.locator("body").innerText();
const chartVisible = await phone.locator("[data-sankey-chart]").isVisible().catch(() => false);
const phoneOk = phoneText.includes("wider screen") && !chartVisible;
console.log("phone gate:", phoneOk, "chartVisible", chartVisible, "snippet", phoneText.slice(0, 180).replace(/\n/g, " | "));
results.push(phoneOk);
await phone.close();

const noErrors = errors.length === 0;
if (!noErrors) console.log("page errors:", errors);
results.push(noErrors);

// --- Saved views (Demo, in-memory) ---
await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);
const viewsDialog = page.getByRole("dialog", { name: "Saved views" });
const menuOpen = (await viewsDialog.count()) === 1;
const menuBox = await viewsDialog.boundingBox();
const vp = page.viewportSize();
const menuInView =
  menuBox != null &&
  vp != null &&
  menuBox.y >= 0 &&
  menuBox.y + menuBox.height <= vp.height &&
  menuBox.height > 80;
console.log("views menu:", menuOpen, "inView", menuInView, menuBox);
results.push(menuOpen && menuInView);

await page.getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(200);
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(200);
await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);
const scrolledDialog = page.getByRole("dialog", { name: "Saved views" });
const scrolledBox = await scrolledDialog.boundingBox();
const scrolledInView =
  scrolledBox != null &&
  vp != null &&
  scrolledBox.y >= 0 &&
  scrolledBox.y + scrolledBox.height <= vp.height;
console.log("views menu scrolled:", scrolledInView, scrolledBox);
results.push(scrolledInView);
await page.getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(200);
await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);

const newInput = page.locator("[data-sankey-new-input]");
await newInput.fill("Stress test");
await page.locator("[data-sankey-new-btn]").click();
await page.waitForTimeout(400);
const stressChip = (await page.locator("[data-sankey-active-view]").innerText()).includes(
  "Stress test",
);
console.log("create view:", stressChip);
results.push(stressChip);

await page.getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(200);
await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);
const renameInput = page.locator("[data-sankey-rename-input]");
await renameInput.fill("Stress renamed");
await page.locator("[data-sankey-rename-btn]").click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(200);
const renamed = (await page.locator("[data-sankey-active-view]").innerText()).includes(
  "Stress renamed",
);
console.log("rename view:", renamed);
results.push(renamed);

await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);
await page.locator("[data-sankey-view-select]").selectOption({ index: 0 });
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(200);
const switched = !(await page.locator("[data-sankey-active-view]").innerText()).includes(
  "Stress renamed",
);
console.log("switch view:", switched);
results.push(switched);

await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);
await page.locator("[data-sankey-view-select]").selectOption({ index: 1 });
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Close" }).click();
await page.waitForTimeout(200);

const expense2 = page.locator(`[data-sankey-amount="${expenseId}"]`);
if ((await expense2.count()) > 0) {
  const amt2 = Number(await expense2.inputValue());
  await expense2.fill(String(amt2 + 500));
  await expense2.blur();
  await page.waitForTimeout(300);
  const dirtyVisible =
    (await page.locator("[data-sankey-active-view]").innerText()).includes("unsaved") ||
    (await page.locator("[data-sankey-dirty]").count()) > 0;
  await page.locator("[data-sankey-views-menu]").click();
  await page.waitForTimeout(200);
  await page.locator("[data-sankey-save-btn]").click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Close" }).click();
  console.log("edit+save:", dirtyVisible);
  results.push(dirtyVisible);
}

await page.locator("[data-sankey-views-menu]").click();
await page.waitForTimeout(200);
page.once("dialog", (d) => d.accept());
await page.locator("[data-sankey-delete-btn]").click();
await page.waitForTimeout(400);
const deleted = !(await page.locator("[data-sankey-active-view]").innerText()).includes(
  "Stress renamed",
);
console.log("delete view:", deleted);
results.push(deleted);

const ok = results.every(Boolean);
console.log(ok ? "SMOKE OK" : "SMOKE FAIL");
await browser.close();
process.exit(ok ? 0 : 1);
