/**
 * Pull US fundamentals from SEC EDGAR Frames (one concept × all filers).
 *
 * Heavy work stays here (roadmap A3) — never in the 10 ms Worker.
 *
 * Usage:
 *   node scripts/edgar-frames.mjs              # latest year/quarter heuristics
 *   node scripts/edgar-frames.mjs --period CY2024Q4
 *   node scripts/edgar-frames.mjs --dry-run    # tickers only, no frames
 *
 * Writes packages/api/data/fundamentals-us.json ({ asOf, period, count, items[] }).
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scoreFramesProxies } from "./lib/frames-proxies.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages/api/data/scout-universe-seed.json");
const outPath = join(root, "packages/api/data/fundamentals-us.json");

const UA = "WealthOS contact@example.com";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const periodArg = (() => {
  const i = args.indexOf("--period");
  return i >= 0 ? args[i + 1] : null;
})();

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${url} → HTTP ${res.status} ${body.slice(0, 120)}`);
  }
  return res.json();
}

/** Prefer recent calendar quarters; Frames lag filings. */
function candidatePeriods() {
  if (periodArg) return [periodArg];
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth(); // 0–11
  const q = Math.floor(m / 3) + 1;
  const out = [];
  let yy = y;
  let qq = q;
  for (let i = 0; i < 6; i++) {
    out.push(`CY${yy}Q${qq}`);
    qq -= 1;
    if (qq < 1) {
      qq = 4;
      yy -= 1;
    }
  }
  return out;
}

function isUsYahooSymbol(sym) {
  if (!sym || typeof sym !== "string") return false;
  if (sym.includes(".")) return false; // .L / .DE / …
  if (sym.includes("-")) return false; // crypto / private stubs
  return /^[A-Z][A-Z0-9]{0,5}$/.test(sym);
}

function padCik(cik) {
  return String(cik).padStart(10, "0");
}

/** Frames rows may be objects or 6-tuples. */
function normalizeFrameRows(data) {
  const rows = data?.data;
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (Array.isArray(row)) {
      return {
        cik: padCik(row[1]),
        entityName: row[2],
        val: row[5],
        end: row[4],
      };
    }
    return {
      cik: padCik(row.cik),
      entityName: row.entityName ?? null,
      val: row.val,
      end: row.end ?? null,
    };
  });
}

async function loadTickerMap() {
  const raw = await fetchJson(
    "https://www.sec.gov/files/company_tickers.json",
  );
  /** @type {Map<string, { ticker: string, cik: string, title: string }>} */
  const byCik = new Map();
  /** @type {Map<string, string>} */
  const cikByTicker = new Map();
  for (const row of Object.values(raw)) {
    const ticker = String(row.ticker ?? "")
      .trim()
      .toUpperCase();
    const cik = padCik(row.cik_str ?? row.cik);
    const title = String(row.title ?? "").trim();
    if (!ticker || !cik) continue;
    byCik.set(cik, { ticker, cik, title });
    cikByTicker.set(ticker, cik);
  }
  return { byCik, cikByTicker };
}

async function fetchFrame(concept, unit, period) {
  const url = `https://data.sec.gov/api/xbrl/frames/us-gaap/${concept}/${unit}/${period}.json`;
  try {
    const data = await fetchJson(url);
    return normalizeFrameRows(data);
  } catch (err) {
    if (String(err.message).includes("HTTP 404")) return [];
    throw err;
  }
}

/**
 * Pick first period that returns a non-empty Revenues-like frame.
 */
async function resolvePeriod(periods) {
  for (const period of periods) {
    await sleep(200);
    const rows = await fetchFrame(
      "RevenueFromContractWithCustomerExcludingAssessedTax",
      "USD",
      period,
    );
    if (rows.length > 0) return { period, sample: rows.length };
    await sleep(200);
    const alt = await fetchFrame("Revenues", "USD", period);
    if (alt.length > 0) return { period, sample: alt.length };
  }
  throw new Error(`No Frames data for periods: ${periods.join(", ")}`);
}

function mergeConcept(map, rows, byCik, field) {
  for (const row of rows) {
    const meta = byCik.get(row.cik);
    if (!meta) continue;
    const sym = meta.ticker;
    const cur = map.get(sym) ?? {
      symbol: sym,
      cik: row.cik,
      name: meta.title,
      revenue: null,
      netIncome: null,
      operatingCashFlow: null,
      assets: null,
      period: null,
      asOf: null,
    };
    if (Number.isFinite(row.val)) cur[field] = row.val;
    if (row.end) cur.asOf = row.end;
    map.set(sym, cur);
  }
}

async function main() {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const usSymbols = [
    ...new Set(
      seed
        .map((s) => String(s.symbol ?? "").toUpperCase())
        .filter(isUsYahooSymbol),
    ),
  ].sort();

  console.log(`US symbols in Scout seed: ${usSymbols.length}`);
  if (dryRun) {
    console.log(usSymbols.slice(0, 20).join(", "), "…");
    return;
  }

  console.log("Loading SEC company_tickers.json …");
  const { byCik, cikByTicker } = await loadTickerMap();
  await sleep(250);

  const periods = candidatePeriods();
  console.log("Resolving Frames period …", periods[0]);
  const { period, sample } = await resolvePeriod(periods);
  console.log(`Using period ${period} (sample ${sample} filers)`);

  const concepts = [
    {
      tag: "RevenueFromContractWithCustomerExcludingAssessedTax",
      unit: "USD",
      field: "revenue",
      instant: false,
    },
    { tag: "Revenues", unit: "USD", field: "revenue", instant: false },
    { tag: "NetIncomeLoss", unit: "USD", field: "netIncome", instant: false },
    {
      tag: "NetCashProvidedByUsedInOperatingActivities",
      unit: "USD",
      field: "operatingCashFlow",
      instant: false,
    },
    { tag: "Assets", unit: "USD", field: "assets", instant: true },
  ];

  /** @type {Map<string, any>} */
  const bySymbol = new Map();

  for (const c of concepts) {
    const p = c.instant ? `${period}I` : period;
    await sleep(350);
    console.log(`  frame ${c.tag} / ${p}`);
    const rows = await fetchFrame(c.tag, c.unit, p);
    mergeConcept(bySymbol, rows, byCik, c.field);
  }

  const wanted = new Set(usSymbols);
  const out = [];
  for (const sym of usSymbols) {
    const row = bySymbol.get(sym);
    if (!row) continue;
    if (!wanted.has(sym)) continue;
    const proxies = scoreFramesProxies(row);
    out.push({
      symbol: sym,
      cik: row.cik,
      name: row.name,
      period,
      asOf: row.asOf,
      revenue: row.revenue,
      netIncome: row.netIncome,
      operatingCashFlow: row.operatingCashFlow,
      assets: row.assets,
      growth: proxies.growth,
      quality: proxies.quality,
      source: "sec-frames",
    });
  }

  out.sort((a, b) => a.symbol.localeCompare(b.symbol));
  const payload = {
    asOf: new Date().toISOString().slice(0, 10),
    period,
    count: out.length,
    items: out,
  };
  writeFileSync(outPath, `${JSON.stringify(payload)}\n`);
  console.log(
    `Wrote ${out.length} / ${usSymbols.length} US names → ${outPath}`,
  );
  // Coverage sanity: tickers in seed without a CIK
  const missingCik = usSymbols.filter((s) => !cikByTicker.has(s)).length;
  console.log(`Seed tickers without SEC CIK: ${missingCik}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
