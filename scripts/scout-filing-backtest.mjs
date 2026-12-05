/**
 * Walk-forward check of dated Form 4 buys and first-time 13F names.
 * Form 4 uses the SEC Form 345 extracts (the same open-market code P the desktop
 * XML parser reads). 13F uses the info tables the desktop job downloads.
 * Prices are Yahoo 1y daily bars. Not part of the nightly publish.
 *
 * Hold rule, fixed before reading results:
 *   Horizon is 10 completed sessions after the first trading day on or after
 *   the file date (Form 4) or the filed date (13F). That day must fall within
 *   5 calendar days of the filing, so an old filing is not pinned to the first
 *   bar in the download.
 *   Baseline is the mean forward return on other days of the same names.
 *   A signal holds up only when it fires at least 30 times and its mean
 *   forward return is higher than that baseline.
 *
 *   node scripts/scout-filing-backtest.mjs
 *   node scripts/scout-filing-backtest.mjs --limit=120
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { barsFromYahooChart } from "./scout-scores.mjs";
import { mapPool } from "./lib/scout-scores-util.mjs";
import {
  MANAGERS,
  buildNameIndex,
  fetchJson,
  isUsScoutSymbol,
  list13fFilings,
  padCik,
  pull13fFiling,
  sleep,
} from "./lib/sec-filings.mjs";
import { daysBetween, firstTimesBetween, snapshotHoldings, ymd } from "./lib/scout-filing-signals.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");
const cacheDir = join(root, "data", "local-persist", "scout-filing-backtest");
const UA = "WealthOS/0.5 (https://github.com/naximov-collab/wealth-os)";
const HORIZON = 10;
const MIN_HITS = 30;
const MAX_GAP_DAYS = 5;
/** Yahoo 1y bars cannot price a filing older than this. */
const FILE_START = "2025-09-01";

function argLimit() {
  const hit = process.argv.find((a) => a.startsWith("--limit="));
  const n = hit ? Number(hit.slice("--limit=".length)) : 10000;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 160;
}

function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

function readCache(name) {
  const path = join(cacheDir, name);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function writeCache(name, value) {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(join(cacheDir, name), JSON.stringify(value));
}

function pickUsSymbols(limit) {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const symbols = [];
  const seen = new Set();
  for (const row of seed) {
    const symbol = String(row?.symbol ?? "").trim().toUpperCase();
    if (!isUsScoutSymbol(symbol) || seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
  }
  if (symbols.length <= limit) return symbols;
  const stride = Math.max(1, Math.floor(symbols.length / limit));
  const picked = [];
  for (let i = 0; i < symbols.length && picked.length < limit; i += stride) {
    picked.push(symbols[i]);
  }
  return picked;
}

async function fetchBars(symbol) {
  const cached = readCache(`bars-${symbol.replace(/[^A-Z0-9._-]/g, "_")}.json`);
  if (Array.isArray(cached?.bars) && cached.bars.length > 0) return cached.bars;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
  let lastErr = "empty";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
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
    const bars = barsFromYahooChart(await res.json());
    if (!bars) {
      lastErr = "no bars";
      break;
    }
    writeCache(`bars-${symbol.replace(/[^A-Z0-9._-]/g, "_")}.json`, { symbol, bars });
    return bars;
  }
  throw new Error(lastErr);
}

function entryIndex(bars, eventDay) {
  const day = ymd(eventDay);
  if (!day) return -1;
  const idx = bars.findIndex((bar) => bar[0] >= day);
  if (idx < 0) return -1;
  const gap = daysBetween(day, bars[idx][0]);
  if (gap == null || gap > MAX_GAP_DAYS) return -1;
  return idx;
}

function forwardReturn(bars, index) {
  const now = bars[index]?.[4];
  const later = bars[index + HORIZON]?.[4];
  if (!(now > 0) || !(later > 0)) return null;
  return (later - now) / now;
}

function collectReturns(barsBySymbol, eventsBySymbol) {
  const on = [];
  const off = [];
  for (const [symbol, bars] of barsBySymbol) {
    const signalDays = new Set();
    for (const eventDay of eventsBySymbol.get(symbol) ?? []) {
      const idx = entryIndex(bars, eventDay);
      if (idx < 0 || idx + HORIZON >= bars.length) continue;
      const ret = forwardReturn(bars, idx);
      if (ret == null || !Number.isFinite(ret)) continue;
      signalDays.add(bars[idx][0]);
      on.push(ret);
    }
    for (let i = 0; i < bars.length - HORIZON; i++) {
      if (signalDays.has(bars[i][0])) continue;
      const ret = forwardReturn(bars, i);
      if (ret == null || !Number.isFinite(ret)) continue;
      off.push(ret);
    }
  }
  return { on, off };
}

function verdict(on, off) {
  const signalMean = mean(on);
  const baseMean = mean(off);
  const excess = signalMean != null && baseMean != null ? signalMean - baseMean : null;
  const holds = on.length >= MIN_HITS && excess != null && excess > 0;
  let reason = "holds";
  if (on.length < MIN_HITS) reason = `fewer than ${MIN_HITS} fires`;
  else if (!(excess > 0)) reason = "mean forward return did not beat ordinary days";
  return {
    holds,
    reason,
    hits: on.length,
    ordinaryDays: off.length,
    signalMean,
    baseMean,
    excess,
  };
}

async function loadSubmissions(cik) {
  const name = `sub-${cik}.json`;
  const cached = readCache(name);
  if (cached?.filings?.recent) return cached;
  const body = await fetchJson(`https://data.sec.gov/submissions/CIK${cik}.json`);
  await sleep(120);
  writeCache(name, body);
  return body;
}

const FORM345 = [
  {
    file: "2025q4_form345.zip",
    url: "https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/2025q4_form345.zip",
  },
  {
    file: "2026q1_form345.zip",
    url: "https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/2026q1_form345.zip",
  },
  {
    file: "2026q2_form345.zip",
    url: "https://www.sec.gov/files/datastandardsinnovation/data/insider-transactions-data-sets/2026q2_form345.zip",
  },
];

const SEC_MONTHS = {
  JAN: "01",
  FEB: "02",
  MAR: "03",
  APR: "04",
  MAY: "05",
  JUN: "06",
  JUL: "07",
  AUG: "08",
  SEP: "09",
  OCT: "10",
  NOV: "11",
  DEC: "12",
};

function fromSecDate(value) {
  const m = /^(\d{1,2})-([A-Z]{3})-(\d{4})$/.exec(String(value ?? "").trim().toUpperCase());
  if (!m) return null;
  const month = SEC_MONTHS[m[2]];
  if (!month) return null;
  return `${m[3]}-${month}-${m[1].padStart(2, "0")}`;
}

function readZipTsv(zipPath, entry) {
  return execFileSync("unzip", ["-p", zipPath, entry], {
    maxBuffer: 80 * 1024 * 1024,
  }).toString("utf8");
}

async function ensureZip(spec) {
  const path = join(cacheDir, "zips", spec.file);
  if (existsSync(path)) return path;
  mkdirSync(join(cacheDir, "zips"), { recursive: true });
  const res = await fetch(spec.url, {
    headers: { "User-Agent": "WealthOS contact@example.com" },
  });
  if (!res.ok) throw new Error(`${spec.file} HTTP ${res.status}`);
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  return path;
}

function insiderEventsFrom345(universe) {
  /** @type {Map<string, Set<string>>} */
  const events = new Map();
  let purchaseRows = 0;
  for (const spec of FORM345) {
    const zipPath = join(cacheDir, "zips", spec.file);
    const submission = readZipTsv(zipPath, "SUBMISSION.tsv").split("\n");
    const head = submission[0].split("\t");
    const iAcc = head.indexOf("ACCESSION_NUMBER");
    const iDate = head.indexOf("FILING_DATE");
    const iType = head.indexOf("DOCUMENT_TYPE");
    const iSym = head.indexOf("ISSUERTRADINGSYMBOL");
    /** @type {Map<string, { symbol: string, fileDate: string }>} */
    const byAcc = new Map();
    for (let i = 1; i < submission.length; i++) {
      if (!submission[i]) continue;
      const cols = submission[i].split("\t");
      if (cols[iType] !== "4") continue;
      const symbol = String(cols[iSym] ?? "").trim().toUpperCase();
      if (!universe.has(symbol)) continue;
      const fileDate = fromSecDate(cols[iDate]);
      if (!fileDate || fileDate < FILE_START) continue;
      byAcc.set(cols[iAcc], { symbol, fileDate });
    }
    for (const entry of ["NONDERIV_TRANS.tsv", "DERIV_TRANS.tsv"]) {
      const lines = readZipTsv(zipPath, entry).split("\n");
      const transHead = lines[0].split("\t");
      const acc = transHead.indexOf("ACCESSION_NUMBER");
      const code = transHead.indexOf("TRANS_CODE");
      for (let i = 1; i < lines.length; i++) {
        if (!lines[i]) continue;
        const cols = lines[i].split("\t");
        if (cols[code] !== "P") continue;
        const meta = byAcc.get(cols[acc]);
        if (!meta) continue;
        purchaseRows += 1;
        const dates = events.get(meta.symbol) ?? new Set();
        dates.add(meta.fileDate);
        events.set(meta.symbol, dates);
      }
    }
    console.log(`form345 ${spec.file} universe filings ${byAcc.size} names ${events.size}`);
  }
  const out = new Map();
  let fileDates = 0;
  for (const [symbol, dates] of events) {
    fileDates += dates.size;
    out.set(symbol, [...dates]);
  }
  return {
    events: out,
    scanned: universe.size,
    parsed: purchaseRows,
    buys: fileDates,
    failures: [],
  };
}

async function thirteenEvents(seed) {
  const nameIndex = buildNameIndex(seed);
  const universe = new Set(
    seed.map((row) => String(row.symbol ?? "").trim().toUpperCase()).filter(Boolean),
  );
  /** @type {Map<string, string[]>} */
  const events = new Map();
  const failures = [];
  let diffs = 0;
  for (const manager of MANAGERS) {
    try {
      const submissions = await loadSubmissions(padCik(manager.cik));
      const filings = list13fFilings(submissions, 5);
      const pulled = [];
      for (const filing of filings) {
        const cacheName = `13f-${filing.accession}.json`;
        let row = readCache(cacheName);
        if (!row?.holdings) {
          const live = await pull13fFiling(manager, filing, nameIndex, 150);
          row = {
            accession: live.accession,
            filed: live.filed,
            period: live.period,
            holdings: live.holdings.map((h) => ({
              cusip: h.cusip,
              symbol: h.symbol,
              weight: h.weight,
            })),
          };
          writeCache(cacheName, row);
        }
        pulled.push(row);
      }
      for (let i = 0; i < pulled.length - 1; i++) {
        const current = pulled[i];
        const prior = pulled[i + 1];
        const found = firstTimesBetween(
          snapshotHoldings(prior.holdings),
          current.holdings,
          { manager: manager.code, filed: current.filed, period: current.period },
          universe,
        );
        diffs += 1;
        for (const row of found) {
          const list = events.get(row.symbol) ?? [];
          list.push(row.filed);
          events.set(row.symbol, list);
        }
        console.log(
          `13f ${manager.label} filed ${current.filed} first-time ${found.length}`,
        );
      }
    } catch (err) {
      failures.push(`${manager.label}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return { events, diffs, failures };
}

async function barsFor(symbols) {
  /** @type {Map<string, object[]>} */
  const barsBySymbol = new Map();
  const failures = [];
  let ok = 0;
  await mapPool(symbols, 4, async (symbol) => {
    try {
      const bars = await fetchBars(symbol);
      barsBySymbol.set(symbol, bars);
      ok += 1;
      if (ok % 25 === 0) console.log(`yahoo progress ok=${ok}`);
    } catch (err) {
      if (failures.length < 12) {
        failures.push(`${symbol}: ${err instanceof Error ? err.message : err}`);
      }
    }
  });
  return { barsBySymbol, failures, ok };
}

const limit = argLimit();
const seed = JSON.parse(readFileSync(seedPath, "utf8"));
const symbols = pickUsSymbols(limit);
console.log(`filing backtest symbols=${symbols.length} horizon=${HORIZON} minHits=${MIN_HITS}`);
for (const spec of FORM345) await ensureZip(spec);
const insider = insiderEventsFrom345(new Set(symbols));
const insiderSymbols = [...insider.events.keys()];
const insiderBars = await barsFor(insiderSymbols);
const insiderReturns = collectReturns(insiderBars.barsBySymbol, insider.events);

const thirteen = await thirteenEvents(seed);
const thirteenSymbols = [...thirteen.events.keys()];
const thirteenBars = await barsFor(thirteenSymbols);
const thirteenReturns = collectReturns(thirteenBars.barsBySymbol, thirteen.events);

const report = {
  horizonSessions: HORIZON,
  minHits: MIN_HITS,
  maxGapDays: MAX_GAP_DAYS,
  insider: {
    ...verdict(insiderReturns.on, insiderReturns.off),
    symbolsSampled: insider.scanned,
    form4Parsed: insider.parsed,
    openMarketFilings: insider.buys,
    symbolsWithBuys: insider.events.size,
    barsLoaded: insiderBars.ok,
    failures: [...insider.failures, ...insiderBars.failures],
  },
  first13f: {
    ...verdict(thirteenReturns.on, thirteenReturns.off),
    diffs: thirteen.diffs,
    symbolsWithFirstTime: thirteen.events.size,
    barsLoaded: thirteenBars.ok,
    failures: [...thirteen.failures, ...thirteenBars.failures],
  },
};
writeCache("result.json", report);
console.log(JSON.stringify(report, null, 2));
process.exitCode = 0;
