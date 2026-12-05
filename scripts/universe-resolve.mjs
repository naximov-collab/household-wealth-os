/**
 * Find Yahoo codes for universe names that never return prices.
 *
 * The seed is built from Wikipedia tables, which use Reuters-style codes for
 * some exchanges (AIRP.PA, BNPP.PA, ATCOA.ST, NOVOB.CO). Yahoo answers those
 * with 404, so ~120 names were never scored. For each name without prices,
 * this asks Yahoo search for the company on the same exchange and keeps a
 * match only when Yahoo has recent bars for it. Names already in the list
 * under another code, and names Yahoo cannot find (taken over, delisted), are
 * dropped. The result is `packages/api/data/scout-universe-aliases.json`,
 * which `universe-refresh.mjs` applies on every rebuild.
 *
 *   node scripts/universe-resolve.mjs           # report only
 *   node scripts/universe-resolve.mjs --apply   # write aliases + rewrite the seed
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyUniverseAliases, pickYahooMatch } from "./lib/universe-aliases.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");
const aliasPath = join(root, "packages", "api", "data", "scout-universe-aliases.json");
const barsDir = join(root, "data", "local-persist", "scout-bars");
const UA = "WealthOS/0.5 (https://github.com/naximov-collab/wealth-os)";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Hand-checked codes where search picks a sister company or another exchange
 * (each is still confirmed against Yahoo before use; a duplicate is dropped).
 */
const MANUAL = {
  "VOLVB.ST": "VOLV-B.ST",
  "CAGR.PA": "ACA.PA",
  "MT.PA": "MT.AS",
  "ARGX.AS": "ARGX.BR",
  "ENX.AS": "ENX.PA",
  "STLAM.AS": "STLAM.MI",
  "HNR.DE": "HNR1.DE",
  "QIA.AS": "QIA.DE",
  "HMB.ST": "HM-B.ST",
  "GWI.MI": "CPR.MI",
  "INPST.PA": "INPST.AS",
  "CASP.ST": "CAST.ST",
  "CCH.SW": "CCH.L",
  "HSX": "HSX.L",
  // Smurfit Kappa merged into Smurfit Westrock (2024).
  "SKG.L": "SWR.L",
};

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

async function getJson(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 404) return null;
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await sleep(800 * attempt);
  }
  return null;
}

/** True when Yahoo has daily bars in the last month. */
async function hasBars(symbol) {
  const data = await getJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`,
  );
  const closes = data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
  return closes.some((c) => Number.isFinite(c) && c > 0);
}

async function searchQuotes(name) {
  const q = encodeURIComponent(String(name).slice(0, 60));
  const data = await getJson(
    `https://query1.finance.yahoo.com/v1/finance/search?q=${q}&quotesCount=10&newsCount=0`,
  );
  return Array.isArray(data?.quotes) ? data.quotes : [];
}

function cacheFile(symbol) {
  return join(barsDir, `${String(symbol).toUpperCase().replace(/[^A-Z0-9._-]/g, "_")}.json`);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const seed = readJson(seedPath, []);
  const aliases = readJson(aliasPath, {});
  const inSeed = new Set(seed.map((r) => String(r.symbol).toUpperCase()));
  const resolved = { ...aliases };
  for (const [from, to] of Object.entries(MANUAL)) {
    if (from in resolved || !inSeed.has(from)) continue;
    resolved[from] = inSeed.has(to) ? null : (await hasBars(to)) ? to : null;
    console.log(`${from} → ${resolved[from] ?? "drop"} (hand-checked)`);
  }
  let checked = 0;
  for (const row of seed) {
    const symbol = String(row.symbol).toUpperCase();
    if (symbol in resolved) continue;
    if (existsSync(cacheFile(symbol))) continue; // priced before: fine
    checked += 1;
    if (await hasBars(symbol)) continue;
    const quotes = await searchQuotes(row.name ?? symbol);
    const candidates = pickYahooMatch(symbol, quotes);
    let target = null;
    for (const cand of candidates) {
      if (inSeed.has(cand) && cand !== symbol) {
        // Already listed under the working code: drop the broken duplicate.
        target = null;
        break;
      }
      if (await hasBars(cand)) {
        target = cand;
        break;
      }
    }
    resolved[symbol] = target;
    console.log(`${symbol} (${row.name}) → ${target ?? "drop"}`);
    await sleep(250);
  }
  const renamed = Object.values(resolved).filter(Boolean).length;
  const dropped = Object.values(resolved).filter((v) => v === null).length;
  console.log(`checked ${checked}, renamed ${renamed}, dropped ${dropped}`);
  if (!apply) return;
  writeFileSync(aliasPath, `${JSON.stringify(sortObject(resolved), null, 1)}\n`);
  const next = applyUniverseAliases(seed, resolved);
  writeFileSync(seedPath, `${JSON.stringify(next)}\n`);
  console.log(`seed ${seed.length} → ${next.length} names`);
}

function sortObject(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
