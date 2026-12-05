/**
 * 12-month walk-forward for the retirement brief.
 *
 * Each name is classified once a year (non-overlapping 12-month windows) using
 * only what had been filed by that date. A label is published only when its
 * fires beat (income, growth) or trail (exit) the market's index fund after
 * dividends and HL costs, with a cross-year t-statistic of at least 2 and the
 * earlier and later halves of the years agreeing (lib/backtest-stats.mjs).
 * Rebuy still needs the later low, within 63 sessions, to clear a 2.5% round
 * trip on at least half of its fires.
 *
 *   node scripts/scout-brief-backtest.mjs
 *   node scripts/scout-brief-backtest.mjs --limit=40
 *   node scripts/scout-brief-backtest.mjs --self-check
 *
 * Writes data/local-persist/scout-brief-gates.json. The brief script
 * reads that file. A failed gate publishes an empty list, not a guess.
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { barsFromYahooChart } from "./scout-scores.mjs";
import { isUsScoutSymbol, fetchJson, padCik, sleep, tickerCikMap } from "./lib/sec-filings.mjs";
import { symbolCacheName } from "./lib/scout-scores-util.mjs";
import {
  BRIEF_HORIZON,
  annualsFromCompanyFacts,
  buildMeasure,
  dividendsFromYahooResult,
  parseBriefArgs,
  rebuyTrade,
  scaleChartToMajor,
} from "./lib/scout-brief-measure.mjs";
import {
  benchmarkFor,
  benchmarkReturn,
  cohortStats,
  evidenceSummary,
  roundTripCost,
  totalReturn,
} from "./lib/backtest-stats.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const secDir = join(persistDir, "scout-brief-sec");
const gatesPath = join(persistDir, "scout-brief-gates.json");
const engineSrc = join(root, "packages", "engine", "src", "retirementBrief.ts");
const engineDist = join(root, "packages", "engine", "dist", "retirementBrief.js");
const UA = "WealthOS contact@example.com";
/** One classification a year: 12-month windows that do not overlap. */
const STEP = BRIEF_HORIZON;
const START = 800;
/** SEC annuals saved before every filed version was kept are refetched. */
const SEC_CACHE_VERSION = 2;

const isEntry = Boolean(
  process.argv[1] &&
    pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function ensureEngine() {
  const stale =
    !existsSync(engineDist) || statSync(engineSrc).mtimeMs > statSync(engineDist).mtimeMs;
  if (!stale) return;
  const result = spawnSync("npx", ["tsc", "-p", "packages/engine", "--pretty", "false"], {
    cwd: root,
    shell: true,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error("engine compile failed");
}

async function loadEngine() {
  ensureEngine();
  return import(pathToFileURL(engineDist).href);
}

function pickSymbols(limit) {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const symbols = [];
  const seen = new Set();
  for (const row of seed) {
    const symbol = String(row?.symbol ?? "").trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
  }
  if (!limit || symbols.length <= limit) return symbols;
  const stride = Math.max(1, Math.floor(symbols.length / limit));
  const picked = [];
  for (let i = 0; i < symbols.length && picked.length < limit; i += stride) {
    picked.push(symbols[i]);
  }
  return picked;
}

/**
 * One name's yearly classifications and what followed each, as excess return
 * over the market's index fund: income and growth net of the HL round trip
 * (buying costs money), exit before costs (selling would also cost).
 * @param {string} symbol
 * @param {{ bars: any[], dividends: any[] } | null} bench
 */
function walkOne(symbol, bars, dividends, annuals, engine, bench) {
  /** @type {Array<{ cohort: string, x: number }>} */
  const income = [];
  /** @type {Array<{ cohort: string, x: number }>} */
  const growth = [];
  /** @type {Array<{ cohort: string, x: number }>} */
  const exit = [];
  /** @type {Array<{ cohort: string, x: number }>} */
  const rebuy = [];
  const cost = roundTripCost(symbol);
  for (let i = START; i + BRIEF_HORIZON < bars.length; i += STEP) {
    const day = bars[i][0];
    const slice = bars.slice(0, i + 1);
    const measured = buildMeasure({
      bars: slice,
      dividends: dividends.filter((d) => d.date <= day),
      annuals,
      asOf: day,
    });
    const tape = engine.technicalsFromCloses(measured.closes);
    const row = engine.classifySymbol({
      dividendYears: measured.dividendYears,
      trailingYield: measured.trailingYield,
      yieldHistory: measured.yieldHistory,
      payoutRatio: measured.payoutRatio,
      valuationMultiple: measured.valuationMultiple,
      valuationHistory: measured.valuationHistory,
      businessBroke: engine.latestTwoSoft(measured.growthYoY, measured.fcfYoY),
      price: measured.price,
      tape,
    });
    const ret = totalReturn(bars, dividends, i, i + BRIEF_HORIZON);
    const idx = benchmarkReturn(bench, day, bars[i + BRIEF_HORIZON][0]);
    if (ret == null || idx == null) continue;
    const cohort = day.slice(0, 4);
    if (row.sleeve === "income" && row.role === "build") income.push({ cohort, x: ret - cost - idx });
    if (row.sleeve === "growth" && row.role === "build") growth.push({ cohort, x: ret - cost - idx });
    if (row.role === "broken") exit.push({ cohort, x: ret - idx });
    if (row.role === "rich") {
      const gain = rebuyTrade(bars, dividends, i, row.cheapPrice ?? null, cost);
      if (gain != null) rebuy.push({ cohort, x: gain });
    }
  }
  return { income, growth, exit, rebuy };
}

function selfCheck() {
  const oneYear = Array.from({ length: 40 }, () => ({ cohort: "2020", x: 0.1 }));
  const closed = {
    income: evidenceSummary(cohortStats(oneYear), "above").open,
    rebuy: evidenceSummary(cohortStats(Array.from({ length: 40 }, () => ({ cohort: "2020", x: 0.1 }))), "above").open,
  };
  if (closed.income || closed.rebuy) {
    throw new Error(`self-check expected every gate closed, got ${JSON.stringify(closed)}`);
  }
  const steady = ["2018", "2019", "2020", "2021", "2022", "2023"].flatMap((cohort, k) =>
    Array.from({ length: 8 }, () => ({ cohort, x: 0.04 + k * 0.002 })),
  );
  if (!evidenceSummary(cohortStats(steady), "above").open) {
    throw new Error("self-check expected an open income gate");
  }
  console.log("brief backtest self-check ok");
}

async function fetchChart(symbol) {
  const cached = readJson(join(barsDir, symbolCacheName(symbol)));
  if (cached?.bars?.length) {
    return { bars: cached.bars, dividends: cached.dividends ?? [] };
  }
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    "?range=10y&interval=1d&events=div";
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const bars = barsFromYahooChart(data);
  if (!bars) throw new Error("no bars");
  const result = data?.chart?.result?.[0] ?? null;
  const scaled = scaleChartToMajor(result, {
    bars,
    dividends: dividendsFromYahooResult(result),
  });
  mkdirSync(barsDir, { recursive: true });
  writeFileSync(
    join(barsDir, symbolCacheName(symbol)),
    JSON.stringify({
      symbol,
      fetchedAt: new Date().toISOString(),
      bars: scaled.bars,
      dividends: scaled.dividends,
    }),
  );
  return { bars: scaled.bars, dividends: scaled.dividends };
}

async function annualsFor(symbol, cikByTicker) {
  if (!isUsScoutSymbol(symbol)) {
    return { revenue: [], eps: [], cfo: [], capex: [], shares: [], dividendsPaid: [] };
  }
  const path = join(secDir, symbolCacheName(symbol));
  const cached = readJson(path);
  if (cached?.annuals && cached.v === SEC_CACHE_VERSION) return cached.annuals;
  const cik = cikByTicker.get(symbol);
  if (!cik) return { revenue: [], eps: [], cfo: [], capex: [], shares: [], dividendsPaid: [] };
  await sleep(150);
  const facts = await fetchJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`);
  const annuals = annualsFromCompanyFacts(facts);
  mkdirSync(secDir, { recursive: true });
  writeFileSync(
    path,
    JSON.stringify({ v: SEC_CACHE_VERSION, symbol, fetchedAt: new Date().toISOString(), annuals }),
  );
  return annuals;
}

async function main() {
  const args = parseBriefArgs(process.argv.slice(2));
  if (args.selfCheck) {
    selfCheck();
    return 0;
  }
  const engine = await loadEngine();
  const limit = args.all ? 0 : args.limit || 80;
  const symbols = pickSymbols(limit);
  console.log(`brief backtest symbols=${symbols.length} horizon=${BRIEF_HORIZON}`);
  let cikByTicker = new Map();
  try {
    const cached = readJson(join(secDir, "tickers.json"));
    if (cached?.map) cikByTicker = new Map(Object.entries(cached.map));
    else {
      cikByTicker = tickerCikMap(await fetchJson("https://www.sec.gov/files/company_tickers.json"));
    }
  } catch (err) {
    console.log(`sec map skipped: ${err instanceof Error ? err.message : err}`);
  }
  /** @type {Map<string, { bars: any[], dividends: any[] } | null>} */
  const benches = new Map();
  async function benchFor(symbol) {
    const code = benchmarkFor(symbol);
    if (!benches.has(code)) {
      try {
        benches.set(code, await fetchChart(code));
      } catch (err) {
        console.log(`benchmark ${code} miss ${err instanceof Error ? err.message : err}`);
        benches.set(code, null);
      }
    }
    return benches.get(code) ?? null;
  }
  const income = [];
  const growth = [];
  const exit = [];
  const rebuy = [];
  let fail = 0;
  for (const symbol of symbols) {
    try {
      const chart = await fetchChart(symbol);
      const annuals = await annualsFor(symbol, cikByTicker);
      const bench = await benchFor(symbol);
      const part = walkOne(symbol, chart.bars, chart.dividends, annuals, engine, bench);
      income.push(...part.income);
      growth.push(...part.growth);
      exit.push(...part.exit);
      rebuy.push(...part.rebuy);
      console.log(
        `${symbol} income ${part.income.length} growth ${part.growth.length} rich ${part.rebuy.length} broken ${part.exit.length}`,
      );
    } catch (err) {
      fail += 1;
      console.log(`${symbol} miss ${err instanceof Error ? err.message : err}`);
    }
  }
  const evidence = {
    income: evidenceSummary(cohortStats(income), "above"),
    growth: evidenceSummary(cohortStats(growth), "above"),
    exit: evidenceSummary(cohortStats(exit), "below"),
    // Gain in shares from selling and buying back, after costs and missed dividends.
    rebuy: evidenceSummary(cohortStats(rebuy), "above"),
  };
  const gates = {
    asOf: new Date().toISOString(),
    horizon: BRIEF_HORIZON,
    income: evidence.income.open,
    growth: evidence.growth.open,
    rebuy: evidence.rebuy.open,
    exit: evidence.exit.open,
    fires: {
      income: income.length,
      growth: growth.length,
      rebuy: rebuy.length,
      exit: exit.length,
    },
    evidence,
    method:
      "One classification per name per year, using only filings made by then. Excess total return " +
      "over the market's index fund (SPY, ISF.L, EXSA.DE) over the next 12 months, net of an HL round " +
      "trip for buys. Rich: the sale and buy-back replayed (next open; rebuy price or 63 sessions), " +
      "gain in shares after costs and missed dividends. Opens at a cross-year t of 2 or more with the " +
      "earlier and later years agreeing.",
    caveat:
      "Today's universe leaves out companies that failed or were delisted, which flatters every label.",
    symbols: symbols.length,
    failed: fail,
  };
  mkdirSync(persistDir, { recursive: true });
  writeFileSync(gatesPath, `${JSON.stringify(gates, null, 2)}\n`);
  console.log(
    `gates income=${gates.income} growth=${gates.growth} rebuy=${gates.rebuy} exit=${gates.exit} fires=${JSON.stringify(gates.fires)}`,
  );
  console.log(`evidence ${JSON.stringify(evidence)}`);
  return 0;
}

if (isEntry) {
  main()
    .then((code) => {
      process.exitCode = code ?? 0;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
