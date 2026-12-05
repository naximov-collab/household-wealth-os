/**
 * Nightly Form 4 overlay for Scout.
 * Runs on the desktop beside the tape scores. Never from the Worker.
 *
 * Every universe hit in the search window is considered. Filings already read
 * on an earlier night come from `form4-cache.json` (keyed by accession), so a
 * night only fetches the new ones — a few dozen instead of ~1,600. Reads run
 * four at a time under one shared limit below SEC's 10 requests a second.
 *
 * A filing counts for a ticker only when its issuer CIK is that ticker's CIK
 * (SEC company_tickers.json). The free-text issuerTradingSymbol alone is not
 * trusted: it is typed by the filer and can name a different share class or
 * an old ticker.
 *
 * The caller publishes the tape before this runs, so a failure here costs the
 * night's new insider buys, not the night.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  aggregateOpenMarketBuys,
  fetchForm4Xml,
  isUsScoutSymbol,
  loadCompanyTickers,
  padCik,
  parseForm4Xml,
  searchForm4Hits,
  sleep,
  tickerCikMap,
} from "./sec-filings.mjs";
import {
  INSIDER_WINDOW_DAYS,
  addDays,
  applyFilingFacts,
  ymd,
} from "./scout-filing-signals.mjs";
import { mapPool } from "./scout-scores-util.mjs";

/** Below SEC's published fair-access limit of 10 requests per second. */
const SEC_REQUESTS_PER_SECOND = 8;
const READ_CONCURRENCY = 4;
const CACHE_SAVE_EVERY = 50;

function loadSeed(seedPath) {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  if (!Array.isArray(seed)) throw new Error("scout seed is not a list");
  return seed;
}

function universeSet(seed) {
  return new Set(
    (Array.isArray(seed) ? seed : [])
      .map((row) => String(row?.symbol ?? "").trim().toUpperCase())
      .filter(Boolean),
  );
}

/**
 * One shared pace for every SEC request in a run, whatever the concurrency.
 * @param {number} perSecond
 */
export function makeThrottle(perSecond) {
  const gap = 1000 / perSecond;
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    next = at + gap;
    if (at > now) await sleep(at - now);
  };
}

/** @typedef {{ fileDate: string, symbol?: string, owner?: string, purchases?: number, dates?: string[], none?: true }} CachedFiling */

/**
 * @param {string | undefined} path
 * @returns {Record<string, CachedFiling>}
 */
function loadCache(path) {
  if (!path || !existsSync(path)) return {};
  try {
    const doc = JSON.parse(readFileSync(path, "utf8"));
    return doc?.v === 2 && doc.filings && typeof doc.filings === "object" ? doc.filings : {};
  } catch {
    return {};
  }
}

function saveCache(path, filings) {
  if (!path) return;
  try {
    writeFileSync(path, `${JSON.stringify({ v: 2, filings })}\n`);
  } catch {
    /* the cache only saves time */
  }
}

/** Drop cached filings older than the window so the file stays small. */
export function pruneFilingCache(filings, startDay) {
  const out = {};
  for (const [adsh, row] of Object.entries(filings ?? {})) {
    if (ymd(row?.fileDate) && row.fileDate >= startDay) out[adsh] = row;
  }
  return out;
}

/**
 * Which universe ticker a parsed Form 4 belongs to, by issuer CIK.
 * @param {{ symbol: string, issuerCik?: string }} row
 * @param {Map<string, string>} tickers ticker → CIK (SEC map)
 * @param {Map<string, string>} cikToSymbol CIK → universe ticker
 * @param {Set<string>} us universe US tickers
 * @returns {string | null}
 */
export function symbolForFiling(row, tickers, cikToSymbol, us) {
  const issuerCik = row.issuerCik ? padCik(row.issuerCik) : "";
  if (!issuerCik || issuerCik === "0000000000") return null;
  const stated = String(row.symbol ?? "").toUpperCase();
  if (us.has(stated) && tickers.get(stated) === issuerCik) return stated;
  return cikToSymbol.get(issuerCik) ?? null;
}

/**
 * @param {{ seedPath: string, asOf: string, log: (line: string) => void, cachePath?: string, requestsPerSecond?: number }} opts
 */
export async function collectInsiderRows(opts) {
  const asOfDay = ymd(opts.asOf);
  if (!asOfDay) return [];
  const seed = loadSeed(opts.seedPath);
  const universe = universeSet(seed);
  const us = new Set([...universe].filter(isUsScoutSymbol));
  const start = addDays(asOfDay, -INSIDER_WINDOW_DAYS);
  const tickers = tickerCikMap(await loadCompanyTickers());
  const universeCiks = new Set();
  /** @type {Map<string, string>} */
  const cikToSymbol = new Map();
  for (const symbol of us) {
    const cik = tickers.get(symbol);
    if (!cik) continue;
    universeCiks.add(cik);
    if (!cikToSymbol.has(cik)) cikToSymbol.set(cik, symbol);
  }
  const hits = await searchForm4Hits({
    start,
    end: asOfDay,
    universeCiks,
    sleepMs: 120,
  });
  opts.log(`form4 search hits ${hits.length} window ${start} → ${asOfDay}`);

  const cache = pruneFilingCache(loadCache(opts.cachePath), start);
  const pending = [];
  const seen = new Set();
  for (const hit of hits) {
    if (!hit.adsh || seen.has(hit.adsh)) continue;
    seen.add(hit.adsh);
    if (!cache[hit.adsh]) pending.push(hit);
  }
  opts.log(`form4 cached ${seen.size - pending.length}, new to read ${pending.length}`);

  const throttle = makeThrottle(opts.requestsPerSecond ?? SEC_REQUESTS_PER_SECOND);
  let reads = 0;
  let missing = 0;
  await mapPool(pending, READ_CONCURRENCY, async (hit) => {
    const xml = await fetchForm4Xml({ ...hit, throttle });
    reads += 1;
    if (reads % 100 === 0) opts.log(`form4 read ${reads} of ${pending.length}`);
    if (!xml) {
      // Not cached: a failed read is tried again next night.
      missing += 1;
      return;
    }
    const row = parseForm4Xml(xml);
    cache[hit.adsh] = row
      ? {
          fileDate: hit.fileDate,
          issuerCik: row.issuerCik,
          symbol: row.symbol,
          owner: row.owner,
          purchases: row.purchases,
          dates: row.dates,
        }
      : { fileDate: hit.fileDate, none: true };
    if (reads % CACHE_SAVE_EVERY === 0) saveCache(opts.cachePath, cache);
  });
  saveCache(opts.cachePath, cache);

  const parsed = [];
  for (const adsh of seen) {
    const row = cache[adsh];
    if (!row || row.none) continue;
    const symbol = symbolForFiling(row, tickers, cikToSymbol, us);
    if (!symbol) continue;
    parsed.push({
      symbol,
      owner: row.owner,
      purchases: row.purchases,
      dates: row.dates,
      fileDate: row.fileDate,
      accession: adsh,
    });
  }
  const rows = aggregateOpenMarketBuys(parsed);
  opts.log(
    `form4 open-market names ${rows.length} (read ${reads} new, ${missing} unreadable)`,
  );
  return rows;
}

/**
 * @param {{ asOf: string, sessionDay?: string, items?: Record<string, object> }} overlay
 * @param {{ seedPath: string, log: (line: string) => void, cachePath?: string }} opts
 */
export async function attachFilingSignals(overlay, opts) {
  const asOf = overlay.asOf || new Date().toISOString();
  const seed = loadSeed(opts.seedPath);
  const universe = universeSet(seed);
  let insiders;
  try {
    insiders = await collectInsiderRows({
      seedPath: opts.seedPath,
      asOf,
      log: opts.log,
      cachePath: opts.cachePath,
    });
  } catch (err) {
    opts.log(`form4 unavailable: ${err instanceof Error ? err.message : err}`);
    throw err;
  }
  const items = applyFilingFacts({ ...(overlay.items ?? {}) }, {
    insiders,
    asOf,
    universe,
  });
  return { overlay: { ...overlay, asOf, items } };
}

/**
 * The previous run's insider buys, re-applied to fresh scores, so the tape can
 * publish before the SEC pass. Buys older than the 21-day window drop out.
 * @param {{ asOf: string, items?: Record<string, object> }} overlay
 * @param {{ items?: Record<string, any> } | null} previous
 * @param {unknown[]} seed
 */
export function carryFilingSignals(overlay, previous, seed) {
  const insiders = [];
  for (const [symbol, row] of Object.entries(previous?.items ?? {})) {
    if (!row?.form4FileDate) continue;
    insiders.push({
      symbol,
      lastFileDate: row.form4FileDate,
      buyerCount: row.form4BuyerCount,
      purchaseCount: row.form4PurchaseCount,
    });
  }
  const items = applyFilingFacts({ ...(overlay.items ?? {}) }, {
    insiders,
    asOf: overlay.asOf,
    universe: universeSet(seed),
  });
  return { ...overlay, items };
}
