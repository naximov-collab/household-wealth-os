/**
 * Desktop retirement brief. Yahoo 10y prices and dividends, SEC annuals
 * for US names, long-window technicals. Publishes one short JSON column.
 * The Worker only reads it.
 *
 *   node scripts/scout-brief.mjs
 *   node scripts/scout-brief.mjs --limit=3 --skip-publish --silent --plain
 *   node scripts/scout-brief.mjs --self-check
 *
 * A console run draws the feed and plays a loop. A scheduled run passes
 * --silent --plain (no TTY) and stays quiet. A brief failure must not
 * fail the tape scores job — that hook swallows this exit code.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { barsFromYahooChart } from "./scout-scores.mjs";
import { createFeed } from "./lib/scout-brief-ui.mjs";
import { startBitLoop, writeLoopWav } from "./lib/scout-brief-audio.mjs";
import { isUsScoutSymbol, fetchJson, padCik, sleep, tickerCikMap } from "./lib/sec-filings.mjs";
import {
  latestUsCashSessionDay,
  sessionDayFor,
  symbolCacheName,
  trimToSession,
} from "./lib/scout-scores-util.mjs";
import { isCoinSymbol, readHeldFromD1 } from "./lib/scout-held.mjs";
import {
  annualsFromCompanyFacts,
  buildMeasure,
  compactBrief,
  dividendsFromYahooResult,
  parseBriefArgs,
  scaleChartToMajor,
  resolveBookSymbol,
  sqlUpdateBrief,
  tickerByStockFromSource,
} from "./lib/scout-brief-measure.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const secDir = join(persistDir, "scout-brief-sec");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");
const logPath = join(persistDir, "scout-brief.log");
const outPath = join(persistDir, "scout-brief.json");
const gatesPath = join(persistDir, "scout-brief-gates.json");
const sqlPath = join(persistDir, "scout-brief-update.sql");
const wavPath = join(persistDir, "scout-brief-loop.wav");
const liveStorePath = join(persistDir, "live-store.json");
const engineSrc = join(root, "packages", "engine", "src", "retirementBrief.ts");
const engineDist = join(root, "packages", "engine", "dist", "retirementBrief.js");

const UA = "WealthOS contact@example.com";
const CHART_MAX_BYTES = 4_000_000;
const SEC_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const LOG_MAX_BYTES = 200_000;

const EMPTY_ANNUALS = {
  revenue: [],
  eps: [],
  cfo: [],
  capex: [],
  shares: [],
  dividendsPaid: [],
};

const isEntry = Boolean(
  process.argv[1] &&
    pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

function ensureDirs() {
  mkdirSync(barsDir, { recursive: true });
  mkdirSync(secDir, { recursive: true });
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value)}\n`);
}

function appendLog(line) {
  const text = `${new Date().toISOString()} ${line}\n`;
  try {
    ensureDirs();
    let prev = "";
    if (existsSync(logPath)) {
      prev = readFileSync(logPath, "utf8");
      if (prev.length > LOG_MAX_BYTES) prev = prev.slice(prev.length - Math.floor(LOG_MAX_BYTES / 2));
    }
    writeFileSync(logPath, prev + text);
  } catch {
    /* best-effort */
  }
}

function ensureEngine() {
  let stale = !existsSync(engineDist);
  if (!stale) stale = statSync(engineSrc).mtimeMs > statSync(engineDist).mtimeMs;
  if (!stale) return;
  const result = spawnSync(
    "npx",
    ["tsc", "-p", "packages/engine", "--pretty", "false"],
    { cwd: root, shell: true, stdio: "inherit" },
  );
  if (result.status !== 0) throw new Error("engine compile failed");
}

async function loadEngine() {
  ensureEngine();
  return import(pathToFileURL(engineDist).href);
}

function loadSeedSymbols(limit) {
  const seed = readJson(seedPath);
  if (!Array.isArray(seed)) throw new Error(`missing seed at ${seedPath}`);
  const symbols = [];
  const seen = new Set();
  /** @type {Map<string, string>} */
  const byName = new Map();
  for (const row of seed) {
    const symbol = String(row?.symbol ?? "").trim().toUpperCase();
    const name = String(row?.name ?? "").trim().toLowerCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
    if (name && !byName.has(name)) byName.set(name, symbol);
  }
  return {
    symbols: limit > 0 ? symbols.slice(0, limit) : symbols,
    byName,
  };
}

/**
 * Extra tickers the household holds, so a name outside the index is still scored.
 * A limited smoke run skips the book. Pounds stay in memory for the console split only.
 */
function readBook(byName) {
  const store = readJson(liveStorePath);
  const bags = store?.bags;
  if (!bags || typeof bags !== "object") return { symbols: [], values: new Map() };
  let snap = null;
  let overrides = null;
  try {
    snap = JSON.parse(bags["hl-portfolio-snapshot-v2"] || "null");
  } catch {
    snap = null;
  }
  try {
    overrides = JSON.parse(bags["wealth-os-holding-overrides-v1"] || "null");
  } catch {
    overrides = null;
  }
  let tickerByStock = new Map();
  try {
    tickerByStock = tickerByStockFromSource(
      readFileSync(join(root, "packages", "shared", "src", "tickers.ts"), "utf8"),
    );
  } catch {
    tickerByStock = new Map();
  }
  /** @type {Map<string, string>} */
  const tickerByKey = new Map();
  for (const row of overrides?.overrides ?? []) {
    const ticker = String(row?.yahooTicker ?? "").trim().toUpperCase();
    if (row?.key && ticker) tickerByKey.set(row.key, ticker);
  }
  const symbols = [];
  /** @type {Map<string, number>} */
  const values = new Map();
  const holdings = (snap?.holdings ?? []).filter((h) => h?.heldQty > 0);
  /** @type {Array<{ stock: string, key: string, valueGbp: number | null }>} */
  const lines = [];
  if (holdings.length > 0) {
    for (const h of holdings) {
      const stock = String(h.stock ?? "");
      const key = `${h.owner}|${h.account}|${stock}`;
      const mv = snap?.marketValues?.[key];
      lines.push({ stock, key, valueGbp: typeof mv === "number" ? mv : null });
    }
  } else {
    for (const [key, mv] of Object.entries(snap?.marketValues ?? {})) {
      if (!(typeof mv === "number" && mv > 0)) continue;
      lines.push({ stock: key.split("|").slice(2).join("|"), key, valueGbp: mv });
    }
  }
  for (const line of lines) {
    const ticker = resolveBookSymbol({
      stock: line.stock,
      key: line.key,
      tickerByKey,
      tickerByStock,
      byName,
    });
    if (!ticker) continue;
    symbols.push(ticker);
    if (typeof line.valueGbp === "number" && line.valueGbp > 0) {
      values.set(ticker, (values.get(ticker) ?? 0) + line.valueGbp);
    }
  }
  return { symbols: [...new Set(symbols)], values };
}

/** A 12-month check older than this is not trusted: every gate stays closed. */
const GATES_MAX_AGE_DAYS = 8;

function loadGates() {
  const file = readJson(gatesPath);
  const age = (Date.now() - Date.parse(String(file?.asOf ?? ""))) / 86_400_000;
  if (!(age >= 0 && age <= GATES_MAX_AGE_DAYS)) {
    return { income: false, growth: false, rebuy: false, exit: false, stale: true };
  }
  return {
    income: file?.income === true,
    growth: file?.growth === true,
    rebuy: file?.rebuy === true,
    exit: file?.exit === true,
    stale: false,
  };
}

async function fetchChart(symbol) {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    "?range=10y&interval=1d&events=div";
  let lastErr = "empty";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(25_000),
      });
      if (res.status === 429) {
        lastErr = "429";
        await sleep(1500 * attempt);
        continue;
      }
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        await sleep(600 * attempt);
        continue;
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength > CHART_MAX_BYTES) {
        lastErr = "body too large";
        continue;
      }
      const data = JSON.parse(new TextDecoder().decode(buf));
      const bars = barsFromYahooChart(data);
      if (!bars) {
        lastErr = "no bars";
        continue;
      }
      const result = data?.chart?.result?.[0] ?? null;
      return scaleChartToMajor(result, { bars, dividends: dividendsFromYahooResult(result) });
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      await sleep(600 * attempt);
    }
  }
  throw new Error(lastErr);
}

function loadChartCache(symbol, sessionDay) {
  const cache = readJson(join(barsDir, symbolCacheName(symbol)));
  // A held-name file from the candle job has 5 years and no dividends: refetch.
  if (!cache?.bars?.length || cache.extra === true) return null;
  const last = cache.bars[cache.bars.length - 1][0];
  if (!last || last < sessionDay) return null;
  return {
    bars: cache.bars,
    dividends: Array.isArray(cache.dividends) ? cache.dividends : [],
  };
}

function saveChartCache(symbol, chart) {
  const lastDay = chart.bars.length > 0 ? chart.bars[chart.bars.length - 1][0] : null;
  writeJson(join(barsDir, symbolCacheName(symbol)), {
    symbol,
    fetchedAt: new Date().toISOString(),
    lastDay,
    bars: chart.bars,
    dividends: chart.dividends,
  });
}

async function loadAnnuals(symbol, cikByTicker) {
  if (!isUsScoutSymbol(symbol)) return EMPTY_ANNUALS;
  const path = join(secDir, symbolCacheName(symbol));
  const cached = readJson(path);
  const age = cached?.fetchedAt ? Date.now() - Date.parse(cached.fetchedAt) : Infinity;
  if (cached?.annuals && age < SEC_MAX_AGE_MS) return cached.annuals;
  const cik = cikByTicker.get(symbol);
  if (!cik) return EMPTY_ANNUALS;
  await sleep(150);
  try {
    const facts = await fetchJson(
      `https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`,
    );
    const annuals = annualsFromCompanyFacts(facts);
    writeJson(path, { symbol, fetchedAt: new Date().toISOString(), annuals });
    return annuals;
  } catch {
    if (cached?.annuals) return cached.annuals;
    return EMPTY_ANNUALS;
  }
}

async function loadCikMap() {
  const path = join(secDir, "tickers.json");
  const cached = readJson(path);
  const age = cached?.fetchedAt ? Date.now() - Date.parse(cached.fetchedAt) : Infinity;
  if (cached?.map && age < SEC_MAX_AGE_MS) return new Map(Object.entries(cached.map));
  const json = await fetchJson("https://www.sec.gov/files/company_tickers.json");
  const map = tickerCikMap(json);
  writeJson(path, {
    fetchedAt: new Date().toISOString(),
    map: Object.fromEntries(map),
  });
  return map;
}

function resolveWrangler() {
  const candidates = [
    join(root, "node_modules", "wrangler", "bin", "wrangler.js"),
    join(root, "packages", "api", "node_modules", "wrangler", "bin", "wrangler.js"),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

async function publishSql(sql, file, where) {
  // A file goes through D1 import, which locks the database and has been
  // rejecting a valid login with code 10000. A short statement uses the query API.
  const commandOk = Buffer.byteLength(sql) < 24_000;
  const attempts = commandOk
    ? [
        ["d1", "execute", "wealth-os", where, "--yes", "--command", sql],
        ["d1", "execute", "wealth-os", where, "--yes", "--file", file],
      ]
    : [["d1", "execute", "wealth-os", where, "--yes", "--file", file]];
  let lastErr = "publish failed";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const args = attempts[Math.min(attempt, attempts.length) - 1];
    try {
      await runWrangler(args);
      return;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      appendLog(`publish attempt ${attempt} failed`);
      await sleep(1500 * attempt);
    }
  }
  throw new Error(lastErr.split("\n").find((line) => /error|failed|auth/i.test(line)) || lastErr);
}

function runWrangler(args) {
  const wrangler = resolveWrangler();
  if (!wrangler) return Promise.reject(new Error("wrangler.js not found — run npm install"));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], {
      cwd: join(root, "packages", "api"),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c) => {
      stdout += c;
    });
    child.stderr.on("data", (c) => {
      stderr += c;
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("wrangler timed out"));
    }, 120_000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || stdout.trim() || `wrangler exit ${code}`));
    });
  });
}

function highOnlyInput() {
  return {
    dividendYears: [],
    trailingYield: null,
    yieldHistory: [],
    payoutRatio: null,
    valuationMultiple: null,
    valuationHistory: [],
    businessBroke: false,
    price: 100,
    tape: {
      aboveMa200: true,
      aboveMa50w: true,
      bandPos: 0.95,
      weeklyMacdUp: true,
      mom12m: 0.2,
      vol3y: 0.18,
      maxDrawdown5y: 0.12,
      belowHigh5y: 0.01,
    },
  };
}

async function selfCheck(engine) {
  const row = engine.classifySymbol(highOnlyInput());
  if (row.role !== "none" || row.nearHigh !== true) {
    throw new Error(`self-check wanted role none near a high, got ${row.role}`);
  }
  console.log("self-check ok role=none nearHigh");
}

async function main() {
  const args = parseBriefArgs(process.argv.slice(2));
  if (args.selfCheck) {
    const engine = await loadEngine();
    await selfCheck(engine);
    return 0;
  }

  const engine = await loadEngine();
  const useTty = Boolean(process.stdout.isTTY) && !args.plain;
  const silent = args.silent || !process.stdout.isTTY;
  const feed = createFeed({
    tty: useTty,
    silent,
    log: (line) => {
      appendLog(line);
      if (!useTty) console.log(line);
    },
  });
  let stopMusic = () => {};
  let closed = false;
  function finish() {
    if (closed) return;
    closed = true;
    stopMusic();
    feed.close();
  }
  process.on("exit", finish);
  process.on("SIGINT", () => {
    finish();
    process.exit(130);
  });

  if (useTty && !silent) {
    try {
      ensureDirs();
      writeLoopWav(wavPath);
      stopMusic = startBitLoop(wavPath);
      feed.set({ music: "on" });
    } catch {
      feed.set({ music: "off" });
    }
  } else {
    feed.set({ music: "off" });
  }

  try {
    const sessionDay = latestUsCashSessionDay();
    const seed = loadSeedSymbols(args.limit);
    // Holdings as the website last synced them (coins left out: the brief is
    // about shares). The old desktop copy is only a fallback when D1 is unreachable.
    let book = { symbols: [], values: new Map() };
    if (args.limit === 0) {
      const d1Held = await readHeldFromD1(runWrangler, args.local ? "--local" : "--remote");
      if (d1Held) {
        book = { symbols: d1Held.filter((s) => !isCoinSymbol(s)), values: new Map() };
        feed.note(`holdings ${book.symbols.length} from the website`);
      } else {
        book = readBook(seed.byName);
        feed.note(`holdings ${book.symbols.length} (desktop snapshot)`);
      }
    }
    const symbols = [...new Set([...seed.symbols, ...book.symbols])];
    const gates = loadGates();
    feed.set({ total: symbols.length, step: "index", detail: `${symbols.length} names` });
    if (gates.stale) feed.note("12-month check missing or over 8 days old: every gate closed");
    feed.note(`session ${sessionDay}  gates income:${gates.income ? "open" : "closed"} growth:${gates.growth ? "open" : "closed"} rebuy:${gates.rebuy ? "open" : "closed"} exit:${gates.exit ? "open" : "closed"}`);

    let cikByTicker = new Map();
    const needsUs = symbols.some((symbol) => isUsScoutSymbol(symbol));
    if (needsUs) {
      feed.set({ step: "sec map", detail: "company tickers" });
      try {
        cikByTicker = await loadCikMap();
        feed.note(`sec tickers ${cikByTicker.size}`);
      } catch (err) {
        feed.note(`sec map skipped: ${err instanceof Error ? err.message : err}`);
      }
    }

    /** @type {Array<Record<string, unknown> & { symbol: string }>} */
    const classified = [];
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < symbols.length; i++) {
      const symbol = symbols[i];
      feed.set({
        symbol,
        done: i,
        step: "prices",
        detail: "10y bars + dividends",
        role: "",
      });
      try {
        // The name's own market session; a still-trading bar is dropped.
        const symbolSession = sessionDayFor(symbol);
        let chart = loadChartCache(symbol, symbolSession);
        if (!chart) {
          chart = await fetchChart(symbol);
          chart = { ...chart, bars: trimToSession(chart.bars, symbolSession) };
          saveChartCache(symbol, chart);
        } else {
          chart = { ...chart, bars: trimToSession(chart.bars, symbolSession) };
        }
        feed.set({ step: "filings", detail: isUsScoutSymbol(symbol) ? "sec annuals" : "price history only" });
        const annuals = await loadAnnuals(symbol, cikByTicker);
        const measured = buildMeasure({
          bars: chart.bars,
          dividends: chart.dividends,
          annuals,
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
        classified.push({ symbol, ...row });
        ok += 1;
        const yieldText = row.yield != null ? ` yield ${(row.yield * 100).toFixed(1)}%` : "";
        feed.set({
          step: "classified",
          detail: `${row.sleeve ?? "—"} ${row.role}`,
          role: `${symbol}  ${row.sleeve ?? "unclassified"}  ${row.role}  ${row.why ?? ""}${yieldText}`,
          ok,
          fail,
        });
        feed.note(`${symbol}  ${row.sleeve ?? "—"} ${row.role} ${row.why ?? ""}`.trim());
      } catch (err) {
        fail += 1;
        feed.set({ fail, step: "miss", detail: err instanceof Error ? err.message : String(err) });
        feed.note(`${symbol} miss ${err instanceof Error ? err.message : err}`);
      }
      feed.set({ done: i + 1 });
    }

    const heldSet = new Set(book.symbols.map((s) => s.toUpperCase()));
    const lists = engine.pickStudyLists(classified, heldSet);
    const income = gates.income ? lists.income : [];
    const growth = gates.growth ? lists.growth : [];
    const incomeNote = gates.income
      ? income.length === 0
        ? "No name cleared the dividend history."
        : null
      : "The 12-month income check has not cleared, so this list stays empty.";
    const growthNote = gates.growth
      ? growth.length === 0
        ? "No name cleared the earnings history."
        : null
      : "The 12-month growth check has not cleared, so this list stays empty.";
    const held = classified
      .filter((row) => heldSet.has(row.symbol.toUpperCase()))
      .slice(0, 80);
    const preIncome = lists.income.length;
    const preGrowth = lists.growth.length;
    feed.note(
      `pre-gate income builds ${preIncome} growth builds ${preGrowth}  publish income ${income.length} growth ${growth.length} held ${held.length}`,
    );

    if (useTty && book.values.size > 0) {
      const weights = [];
      for (const [symbol, valueGbp] of book.values) {
        const row = classified.find((item) => item.symbol.toUpperCase() === symbol);
        const sleeve =
          row?.sleeve === "income" || row?.sleeve === "growth" ? row.sleeve : "unclassified";
        weights.push({ valueGbp, sleeve });
      }
      const split = engine.sleeveSplit(weights, 0.3, 5000);
      feed.note(engine.splitSentence(split));
    }

    const payload = compactBrief({
      asOf: new Date().toISOString(),
      gates,
      income,
      growth,
      held,
      incomeNote,
      growthNote,
    });
    ensureDirs();
    writeJson(outPath, payload);
    feed.set({ step: "written", detail: "local brief" });

    if (args.skipPublish) {
      feed.note("skip publish");
      feed.set({ step: "done", detail: `ok ${ok} fail ${fail}` });
      return fail === symbols.length && symbols.length > 0 ? 2 : 0;
    }

    const sql = sqlUpdateBrief(payload);
    if (!sql) {
      feed.note("brief dropped — statement over 100KB. Tape row left as it was.");
      return 0;
    }
    writeFileSync(sqlPath, sql);
    const where = args.local ? "--local" : "--remote";
    feed.set({ step: "publish", detail: where });
    await publishSql(sql, sqlPath, where);
    feed.note(`published brief (${args.local ? "local" : "remote"})`);
    feed.set({ step: "done", detail: `ok ${ok} fail ${fail}` });
    return 0;
  } finally {
    finish();
  }
}

if (isEntry) {
  main()
    .then((code) => {
      process.exitCode = code ?? 0;
    })
    .catch((err) => {
      appendLog(`fatal ${err instanceof Error ? err.stack || err.message : err}`);
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
