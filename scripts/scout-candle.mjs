/**
 * Weekly-candle scan. Reads the prices the brief already stored.
 * Publishes one short column. Does not fetch quotes and does not
 * rewrite the retirement brief.
 *
 *   node scripts/scout-candle.mjs
 *   node scripts/scout-candle.mjs --skip-publish --silent --plain
 *
 * A --limit run never publishes, so a smoke cannot replace the live list.
 * The nightly job passes --silent --plain.
 */

import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { latestUsCashSessionDay, publishErrorLine, sessionDayFor, symbolCacheName, trimToSession } from "./lib/scout-scores-util.mjs";
import { resolveBookSymbol, tickerByStockFromSource } from "./lib/scout-brief-measure.mjs";
import {
  compactCandleRow,
  compactDailyEvidence,
  compactDivergenceRow,
  compactSwingEvidence,
  compactDailySignalEvidence,
  compactScannerRank,
  compactEvidence,
  extraCacheFresh,
  packCandle,
  parseCandleArgs,
} from "./lib/scout-candle.mjs";
import { barsFromYahooChart } from "./scout-scores.mjs";
import { readHeldFromD1 } from "./lib/scout-held.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");
const liveStorePath = join(persistDir, "live-store.json");
const sqlPath = join(persistDir, "scout-candle-update.sql");
const evidencePath = join(persistDir, "scout-candle-evidence.json");
const swingEvidencePath = join(persistDir, "scout-swing-evidence.json");
const engineDist = join(root, "packages", "engine", "dist", "longCandle.js");
const divergenceDist = join(root, "packages", "engine", "dist", "dailyDivergence.js");

const isEntry = Boolean(
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function ensureEngine() {
  ensureEngineBuilt(root);
}

function seedNames() {
  const seed = readJson(seedPath);
  /** @type {Map<string, string>} */
  const byName = new Map();
  if (!Array.isArray(seed)) return byName;
  for (const row of seed) {
    const symbol = String(row?.symbol ?? "").trim().toUpperCase();
    const name = String(row?.name ?? "").trim().toLowerCase();
    if (symbol && name && !byName.has(name)) byName.set(name, symbol);
  }
  return byName;
}

/** Tickers the household holds. Values stay out of the log. */
function heldSymbols(byName) {
  const store = readJson(liveStorePath);
  const bags = store?.bags;
  if (!bags || typeof bags !== "object") return [];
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
  const holdings = (snap?.holdings ?? []).filter((h) => h?.heldQty > 0);
  /** @type {Array<{ stock: string, key: string }>} */
  const lines = [];
  if (holdings.length > 0) {
    for (const h of holdings) {
      const stock = String(h.stock ?? "");
      lines.push({ stock, key: `${h.owner}|${h.account}|${stock}` });
    }
  } else {
    for (const [key, mv] of Object.entries(snap?.marketValues ?? {})) {
      if (!(typeof mv === "number" && mv > 0)) continue;
      lines.push({ stock: key.split("|").slice(2).join("|"), key });
    }
  }
  const out = [];
  for (const line of lines) {
    const ticker = resolveBookSymbol({
      stock: line.stock,
      key: line.key,
      tickerByKey,
      tickerByStock,
      byName,
    });
    if (ticker) out.push(ticker);
  }
  return [...new Set(out)];
}

function resolveWrangler() {
  const candidates = [
    join(root, "node_modules", "wrangler", "bin", "wrangler.js"),
    join(root, "packages", "api", "node_modules", "wrangler", "bin", "wrangler.js"),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function runWrangler(args, timeoutMs) {
  const wrangler = resolveWrangler();
  if (!wrangler) return Promise.reject(new Error("wrangler.js not found — run npm install"));
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], {
      cwd: join(root, "packages", "api"),
      windowsHide: true,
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
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise(stdout);
      else reject(new Error(publishErrorLine(`${stderr}\n${stdout}`)));
    });
  });
}

/**
 * The website's held list from D1 (HL holdings plus coins on the Crypto page,
 * e.g. BTC-GBP). Null when D1 cannot be read; the caller falls back to the
 * desktop snapshot.
 */
function heldFromD1(where) {
  return readHeldFromD1(runWrangler, where);
}

const EXTRA_CAP = 40;
const EXTRA_MAX_BYTES = 4_000_000;
const EXTRA_SCAN_MAX_AGE_MS = 7 * 86_400_000;
const UA = "WealthOS/0.7 (https://github.com/naximov-collab/wealth-os)";

/** Five years of daily bars: enough for the 3-year high and the 40-week line. */
async function fetchExtraBars(symbol) {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    "?range=5y&interval=1d";
  let lastErr = "empty";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 404) return null; // Yahoo does not list it: stay quiet
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
      } else {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > EXTRA_MAX_BYTES) throw new Error("body too large");
        const bars = barsFromYahooChart(JSON.parse(new TextDecoder().decode(buf)));
        if (bars) return bars;
        lastErr = "no bars";
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  throw new Error(lastErr);
}

/**
 * Held names the universe price cache lacks (coins such as BTC-GBP and ETH-GBP,
 * or shares outside the universe): fetch their bars into the same folder,
 * marked `extra` so the scan drops them once they are sold.
 */
async function refreshExtraBars(held, say) {
  let fetched = 0;
  let failed = 0;
  let tried = 0;
  for (const symbol of held) {
    if (tried >= EXTRA_CAP) break;
    const path = join(barsDir, symbolCacheName(symbol));
    const doc = readJson(path);
    if (doc && doc.extra !== true) continue; // the brief keeps universe names fresh
    if (doc && extraCacheFresh(doc)) continue;
    tried += 1;
    try {
      const bars = await fetchExtraBars(symbol);
      if (!bars) continue;
      writeFileSync(
        path,
        `${JSON.stringify({
          symbol,
          fetchedAt: new Date().toISOString(),
          lastDay: bars[bars.length - 1][0],
          bars,
          extra: true,
        })}\n`,
      );
      fetched += 1;
    } catch {
      failed += 1;
    }
  }
  if (tried > 0) say(`candle held extras fetched=${fetched} failed=${failed}`);
}

async function publishSql(sql, where) {
  await runWrangler(["whoami"], 60_000);
  writeFileSync(sqlPath, sql);
  const commandOk = Buffer.byteLength(sql) < 24_000;
  const attempts = commandOk
    ? [
        ["d1", "execute", "wealth-os", where, "--yes", "--command", sql],
        ["d1", "execute", "wealth-os", where, "--yes", "--file", sqlPath],
      ]
    : [["d1", "execute", "wealth-os", where, "--yes", "--file", sqlPath]];
  let lastErr = "publish failed";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const args = attempts[Math.min(attempt, attempts.length) - 1];
    try {
      await runWrangler(args, 120_000);
      return;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw new Error(lastErr);
}

async function main() {
  const args = parseCandleArgs(process.argv.slice(2));
  const say = (line) => {
    if (!args.silent) console.log(line);
  };
  /** The outcome line: printed even when silent, so the nightly log can say what happened. */
  const result = (line) => console.log(line);
  if (!existsSync(barsDir)) {
    say("candle no price cache yet");
    return 0;
  }
  ensureEngine();
  const engine = await import(pathToFileURL(engineDist).href);
  const divergence = await import(pathToFileURL(divergenceDist).href);
  const where = args.local ? "--local" : "--remote";
  // The website's list covers coins too; the desktop snapshot is the fallback.
  const d1Held = await heldFromD1(where);
  const held = d1Held ?? heldSymbols(seedNames());
  const heldSet = new Set(held);
  // Price files exist for the scanned list and for holdings outside it (the
  // brief also caches those). A name in neither is a sold holding: skip it so
  // stale prices are not scanned.
  const seedRows = readJson(seedPath);
  const seedSet = new Set(
    (Array.isArray(seedRows) ? seedRows : []).map((r) => String(r?.symbol ?? "").trim().toUpperCase()),
  );
  if (args.limit === 0) await refreshExtraBars(held, say);
  const files = readdirSync(barsDir).filter((name) => name.endsWith(".json"));
  const limited = args.limit > 0 ? files.slice(0, args.limit) : files;
  /** @type {unknown[][]} */
  const rows = [];
  /** @type {unknown[][]} Daily RSI divergences: bullish for any name, bearish only for holdings. */
  const dailyRows = [];
  let scanned = 0;
  for (const name of limited) {
    scanned += 1;
    const doc = readJson(join(barsDir, name));
    const symbol = String(doc?.symbol ?? name.replace(/\.json$/i, "")).trim().toUpperCase();
    // Finished sessions only: a part-day bar reads as a whole candle.
    const bars = Array.isArray(doc?.bars) ? trimToSession(doc.bars, sessionDayFor(symbol)) : null;
    if (!Array.isArray(bars) || bars.length < 40) continue;
    // A coin or off-universe share is read only while held, and only if recent.
    if (
      doc.extra === true &&
      (!heldSet.has(symbol) || !extraCacheFresh(doc, Date.now(), EXTRA_SCAN_MAX_AGE_MS))
    ) {
      continue;
    }
    if (!seedSet.has(symbol) && !heldSet.has(symbol)) continue;
    let read = null;
    try {
      read = engine.longCandleRead(bars);
    } catch {
      read = null;
    }
    const row = read ? compactCandleRow(symbol, read) : null;
    if (row) rows.push(row);
    let daily = null;
    try {
      daily = divergence.dailyRsiDivergence(bars);
    } catch {
      daily = null;
    }
    if (daily && (daily.side === "bullish" || heldSet.has(symbol))) {
      const drow = compactDivergenceRow(symbol, daily, divergence.divergenceSignalScore(daily));
      if (drow) dailyRows.push(drow);
    }
    if (!args.silent && scanned % 200 === 0) say(`candle read ${scanned}/${limited.length}`);
  }
  const asOf = latestUsCashSessionDay();
  // What history says about each verdict (scout-candle-backtest.mjs), if fresh.
  const evidence = compactEvidence(readJson(evidencePath));
  if (!evidence) say("candle evidence missing or over 8 days old: verdicts publish without it");
  const dailyEvidence = compactDailyEvidence(readJson(evidencePath));
  dailyRows.sort((a, b) => Number(b[9] ?? 0) - Number(a[9] ?? 0) || String(a[0]).localeCompare(String(b[0])));
  const packed = packCandle({
    asOf,
    scanned,
    rows,
    heldSymbols: held,
    evidence,
    daily: {
      rows: dailyRows.slice(0, 120),
      evidence: dailyEvidence,
      swing: compactSwingEvidence(readJson(swingEvidencePath), held),
      signals: compactDailySignalEvidence(readJson(evidencePath)),
      // The scanner lab's summary for the Labs page (scripts/scanner-lab.mjs writes it nightly).
      lab: readJson(join(dirname(evidencePath), "scanner-lab", "site.json")),
      // The coin lab: Bitcoin and Ether trend rules (scripts/coin-lab.mjs writes it nightly).
      coins: readJson(join(dirname(evidencePath), "scanner-lab", "coin-site.json")),
      // The market scanner's ranking for the Market scan card (scout-scanner-backtest.mjs writes both nightly).
      rank: compactScannerRank(
        readJson(join(persistDir, "scout-scanner-today.json")),
        readJson(join(persistDir, "scout-scanner-evidence.json")),
        held,
      ),
    },
  });
  const turned = packed.payload.rows.filter((row) => row[1] === "t").length;
  const exits = packed.payload.rows.filter((row) => row[1] === "x").length;
  say(
    `candle scanned=${scanned} reads=${rows.length} published=${packed.payload.rows.length} turned=${turned} exits=${exits} daily-divergences=${dailyRows.length} held=${held.length}${d1Held ? "" : " (desktop snapshot)"}`,
  );
  if (args.limit > 0 || args.skipPublish) {
    result(args.limit > 0 ? "candle skip publish (limited run)" : "candle skip publish");
    return packed.sql ? 0 : 2;
  }
  if (!packed.sql) {
    result("candle dropped — statement over 100KB. Brief left as it was.");
    return 2;
  }
  await publishSql(packed.sql, where);
  const p = packed.payload;
  result(
    `published (${args.local ? "local" : "remote"}): ${p.rows.length} weekly reads, ${p.dv?.length ?? 0} daily divergences, ` +
      `evidence: weekly ${p.ev ? "yes" : "missing"}, daily signals ${p.dse ? Object.keys(p.dse).length : "missing"}, swing ${p.sw ? "yes" : "missing"}`,
  );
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
