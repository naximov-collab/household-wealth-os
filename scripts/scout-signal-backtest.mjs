/**
 * Walk-forward check of Scout tape signals on the same Yahoo 1y daily bars
 * the desktop job already downloads. Not part of the nightly publish.
 *
 * Hold rule, fixed before reading results:
 *   Horizon is 10 completed sessions after the signal day.
 *   A day counts only when that signal's own history is long enough and the
 *   forward close exists. The signal uses bars up to that day only.
 *   Baseline is the mean forward return on those eligible days where the
 *   signal did not fire.
 *   A signal holds up only when it fires on at least 30 days and its mean
 *   forward return is higher than that baseline.
 *
 *   node scripts/scout-signal-backtest.mjs
 *   node scripts/scout-signal-backtest.mjs --limit=80
 */

import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scoutFieldsFromBars } from "./lib/scout-tape-fields.mjs";
import { barsFromYahooChart } from "./scout-scores.mjs";
import { mapPool } from "./lib/scout-scores-util.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");
const cacheDir = join(root, "data", "local-persist", "scout-signal-backtest");
const UA = "WealthOS/0.5 (https://github.com/naximov-collab/wealth-os)";
const HORIZON = 10;
const MIN_HITS = 30;
const PARTICIPATION_BARS = 21;
const TIGHT_BARS = 70;

function argLimit() {
  const hit = process.argv.find((a) => a.startsWith("--limit="));
  const n = hit ? Number(hit.slice("--limit=".length)) : 80;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 80;
}

function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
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
  if (symbols.length <= limit) return symbols;
  const stride = Math.floor(symbols.length / limit);
  const picked = [];
  for (let i = 0; i < symbols.length && picked.length < limit; i += stride) {
    picked.push(symbols[i]);
  }
  return picked;
}

async function fetchBars(symbol) {
  const cachePath = join(cacheDir, `${symbol.replace(/[^A-Z0-9._-]/g, "_")}.json`);
  if (existsSync(cachePath)) {
    const cached = JSON.parse(readFileSync(cachePath, "utf8"));
    if (Array.isArray(cached?.bars) && cached.bars.length > 0) return cached.bars;
  }
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
  let lastErr = "empty";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) {
      lastErr = "429";
      await new Promise((r) => setTimeout(r, 1500 * attempt));
      continue;
    }
    if (!res.ok) {
      lastErr = `HTTP ${res.status}`;
      await new Promise((r) => setTimeout(r, 800 * attempt));
      continue;
    }
    const bars = barsFromYahooChart(await res.json());
    if (!bars) {
      lastErr = "no bars";
      break;
    }
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ symbol, bars }));
    return bars;
  }
  throw new Error(lastErr);
}

function forwardReturn(bars, index) {
  const now = bars[index]?.[4];
  const later = bars[index + HORIZON]?.[4];
  if (!(now > 0) || !(later > 0)) return null;
  return (later - now) / now;
}

function evaluate(bars) {
  const participationOn = [];
  const participationOff = [];
  const tightOn = [];
  const tightOff = [];
  for (let i = 0; i < bars.length - HORIZON; i++) {
    const ret = forwardReturn(bars, i);
    if (ret == null || !Number.isFinite(ret)) continue;
    const slice = bars.slice(0, i + 1);
    const day = slice[slice.length - 1][0];
    const fields = scoutFieldsFromBars(slice, day);
    if (slice.length >= PARTICIPATION_BARS) {
      if (fields?.rangePosition != null && fields?.volumeVsMedian != null) {
        participationOn.push(ret);
      } else {
        participationOff.push(ret);
      }
    }
    if (slice.length >= TIGHT_BARS) {
      if (fields?.tightRange != null) tightOn.push(ret);
      else tightOff.push(ret);
    }
  }
  return { participationOn, participationOff, tightOn, tightOff };
}

function verdict(on, off) {
  const signalMean = mean(on);
  const baseMean = mean(off);
  const excess = signalMean != null && baseMean != null ? signalMean - baseMean : null;
  const holds = on.length >= MIN_HITS && excess != null && excess > 0;
  let reason = "holds";
  if (on.length < MIN_HITS) reason = `fewer than ${MIN_HITS} signal days`;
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

const limit = argLimit();
const symbols = pickSymbols(limit);
console.log(`backtest symbols=${symbols.length} horizon=${HORIZON} minHits=${MIN_HITS}`);

const totals = {
  participationOn: [],
  participationOff: [],
  tightOn: [],
  tightOff: [],
};
let ok = 0;
let failed = 0;
const failures = [];

await mapPool(symbols, 4, async (symbol) => {
  try {
    const bars = await fetchBars(symbol);
    const part = evaluate(bars);
    totals.participationOn.push(...part.participationOn);
    totals.participationOff.push(...part.participationOff);
    totals.tightOn.push(...part.tightOn);
    totals.tightOff.push(...part.tightOff);
    ok += 1;
    if (ok % 20 === 0) console.log(`progress ok=${ok} fail=${failed}`);
  } catch (err) {
    failed += 1;
    if (failures.length < 12) {
      failures.push(`${symbol}: ${err instanceof Error ? err.message : err}`);
    }
  }
});

const participation = verdict(totals.participationOn, totals.participationOff);
const tightRange = verdict(totals.tightOn, totals.tightOff);
const report = {
  symbolsRequested: symbols.length,
  symbolsScored: ok,
  symbolsFailed: failed,
  failures,
  horizonSessions: HORIZON,
  minHits: MIN_HITS,
  participation,
  tightRange,
};
mkdirSync(cacheDir, { recursive: true });
writeFileSync(join(cacheDir, "result.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
process.exitCode = ok === 0 ? 1 : 0;
