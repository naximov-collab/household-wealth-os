/**
 * Desktop Scout tape scores — Yahoo 1y bars → RSI / drawdown / momentum.
 *
 * Heavy work stays here (never in the 10 ms Worker). Publishes one compact
 * overlay row to D1; `/api/universe` only serves it.
 *
 *   node scripts/scout-scores.mjs
 *   node scripts/scout-scores.mjs --if-stale
 *   node scripts/scout-scores.mjs --publish-only
 *   node scripts/scout-scores.mjs --limit=5 --skip-publish
 *
 * Install the Windows background task: Install-Scout-Scores.cmd
 * After a successful publish the same process runs the full 12-month
 * check, then the quiet brief. A --limit smoke skips the check.
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { scoutFieldsFromBars } from "./lib/scout-tape-fields.mjs";
import { attachFilingSignals, carryFilingSignals } from "./lib/scout-filing-job.mjs";
import {
  barsAreFresh,
  candleDay,
  followupPlan,
  latestUsCashSessionDay,
  publishErrorLine,
  mapPool,
  mergeOverlays,
  overlayCoversLatestSession,
  latestScoredSessionDay,
  parseArgs,
  sessionDayFor,
  sqlUpsertScores,
  symbolCacheName,
  trimToSession,
} from "./lib/scout-scores-util.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-bars");
const overlayPath = join(persistDir, "scout-tape-scores.json");
const logPath = join(persistDir, "scout-scores.log");
const lockPath = join(persistDir, "scout-scores.lock");
const sqlPath = join(persistDir, "scout-scores-upsert.sql");
const form4CachePath = join(persistDir, "form4-cache.json");
const seedPath = join(root, "packages", "api", "data", "scout-universe-seed.json");

const UA = "WealthOS/0.5 (https://github.com/naximov-collab/wealth-os)";
const CHART_MAX_BYTES = 524_288;
const FETCH_TRIES = 3;
const LOG_MAX_BYTES = 200_000;
let runBriefAfter = false;

function markBrief() {
  if (!parseArgs(process.argv.slice(2)).skipBrief) runBriefAfter = true;
}

export { parseArgs, latestUsCashSessionDay, overlayCoversLatestSession };

function ensureDirs() {
  mkdirSync(barsDir, { recursive: true });
}

function log(line) {
  const stamp = new Date().toISOString();
  const text = `${stamp} ${line}\n`;
  try {
    ensureDirs();
    let prev = "";
    if (existsSync(logPath)) {
      prev = readFileSync(logPath, "utf8");
      if (prev.length > LOG_MAX_BYTES) {
        prev = prev.slice(prev.length - Math.floor(LOG_MAX_BYTES / 2));
      }
    }
    writeFileSync(logPath, prev + text);
  } catch {
    /* log best-effort */
  }
  console.log(line);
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

function acquireLock() {
  ensureDirs();
  if (existsSync(lockPath)) {
    const prev = readJson(lockPath);
    const pid = prev?.pid;
    const startedAt = Date.parse(prev?.startedAt ?? "");
    const ageMs = Number.isFinite(startedAt) ? Date.now() - startedAt : Infinity;
    let alive = false;
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
        alive = true;
      } catch {
        alive = false;
      }
    }
    if (alive && ageMs < 3 * 3600 * 1000) {
      return false;
    }
    try {
      unlinkSync(lockPath);
    } catch {
      /* steal */
    }
  }
  writeJson(lockPath, { pid: process.pid, startedAt: new Date().toISOString() });
  return true;
}

function releaseLock() {
  try {
    const prev = readJson(lockPath);
    if (prev?.pid === process.pid) unlinkSync(lockPath);
  } catch {
    /* ignore */
  }
}

function loadSymbols(limit) {
  const seed = readJson(seedPath);
  if (!Array.isArray(seed)) throw new Error(`missing seed at ${seedPath}`);
  const symbols = [];
  const seen = new Set();
  for (const row of seed) {
    const symbol = String(row?.symbol ?? "")
      .trim()
      .toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
  }
  return limit > 0 ? symbols.slice(0, limit) : symbols;
}

function loadBarCache(symbol) {
  return readJson(join(barsDir, symbolCacheName(symbol)));
}

function saveBarCache(symbol, bars) {
  const lastDay = bars.length > 0 ? bars[bars.length - 1][0] : null;
  writeJson(join(barsDir, symbolCacheName(symbol)), {
    symbol,
    fetchedAt: new Date().toISOString(),
    lastDay,
    bars,
  });
}

export function barsFromYahooChart(data) {
  const result = data?.chart?.result?.[0];
  if (!result) return null;
  const gmtoffset = result.meta?.gmtoffset ?? 0;
  const stamps = result.timestamp ?? [];
  const q = result.indicators?.quote?.[0] ?? {};
  const opens = q.open ?? [];
  const highs = q.high ?? [];
  const lows = q.low ?? [];
  const closes = q.close ?? [];
  const volumes = q.volume ?? [];
  /** @type {Array<[string, number, number, number, number, number]>} */
  const bars = [];
  for (let i = 0; i < stamps.length; i++) {
    const t = stamps[i];
    const close = closes[i];
    if (t == null || close == null || !Number.isFinite(close) || close <= 0) {
      continue;
    }
    const open = opens[i];
    const high = highs[i];
    const low = lows[i];
    const vol = volumes[i];
    const o = open != null && Number.isFinite(open) && open > 0 ? open : close;
    const h = high != null && Number.isFinite(high) && high > 0 ? high : null;
    const l = low != null && Number.isFinite(low) && low > 0 ? low : null;
    const v = vol != null && Number.isFinite(vol) && vol > 0 ? Math.round(vol) : null;
    bars.push([candleDay(t, gmtoffset), o, h, l, close, v]);
  }
  return bars.length > 0 ? bars : null;
}

async function readCapped(res, maxBytes) {
  const buf = await res.arrayBuffer();
  if (buf.byteLength > maxBytes) return null;
  return new TextDecoder().decode(buf);
}

async function fetchYahooBars(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
  let lastErr = "empty";
  for (let attempt = 1; attempt <= FETCH_TRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 429) {
        const wait = Number(res.headers.get("retry-after")) || 5 * attempt;
        await sleep(wait * 1000);
        lastErr = "429";
        continue;
      }
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        await sleep(1000 * 2 ** (attempt - 1));
        continue;
      }
      const raw = await readCapped(res, CHART_MAX_BYTES);
      if (raw == null) {
        lastErr = "body too large";
        continue;
      }
      const bars = barsFromYahooChart(JSON.parse(raw));
      if (bars) return bars;
      lastErr = "no bars";
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await sleep(1000 * 2 ** (attempt - 1));
  }
  throw new Error(lastErr);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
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
  if (!wrangler) {
    return Promise.reject(new Error("wrangler.js not found — run npm install"));
  }
  const cwd = join(root, "packages", "api");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], {
      cwd,
      env: process.env,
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
      child.kill("SIGTERM");
      reject(new Error(`wrangler timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.trim() || stdout.trim() || `wrangler exit ${code}`));
    });
  });
}

async function refreshCloudflareLogin() {
  try {
    // The scores statement is too big for --command, so publish uses D1 import.
    // Import runs before a cold token refresh finishes and returns code 10000.
    // whoami completes that refresh in its own process first.
    await runWrangler(["whoami"], 60_000);
  } catch (err) {
    const line = publishErrorLine(err instanceof Error ? err.message : String(err));
    throw new Error(`Cloudflare login check failed: ${line}`);
  }
}

async function publishOverlay(overlay, local) {
  ensureDirs();
  writeFileSync(sqlPath, sqlUpsertScores(overlay));
  if (!local) await refreshCloudflareLogin();
  const args = [
    "d1",
    "execute",
    "wealth-os",
    local ? "--local" : "--remote",
    "--yes",
    "--file",
    sqlPath,
  ];
  let lastErr = "publish failed";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await runWrangler(args, 120_000);
      return;
    } catch (err) {
      lastErr = publishErrorLine(err instanceof Error ? err.message : String(err));
      log(`publish attempt ${attempt} failed: ${lastErr}`);
      await sleep(2000 * attempt);
    }
  }
  throw new Error(lastErr);
}

async function withFilingSignals(overlay) {
  const result = await attachFilingSignals(overlay, { seedPath, log, cachePath: form4CachePath });
  return result.overlay;
}

function withCarriedFilingSignals(overlay, previous) {
  return carryFilingSignals(overlay, previous, readJson(seedPath) ?? []);
}

async function scoreSymbol(symbol) {
  // Each market's own last finished session (London, Paris, Tokyo, US, with
  // holidays), so European signals are not judged against a US date and a
  // still-trading day's bar is never read as a finished candle.
  const sessionDay = sessionDayFor(symbol);
  const cached = loadBarCache(symbol);
  let bars;
  let fromCache = false;
  if (barsAreFresh(cached, sessionDay)) {
    bars = trimToSession(cached.bars, sessionDay);
    fromCache = true;
  } else {
    bars = trimToSession(await fetchYahooBars(symbol), sessionDay);
    if (bars.length === 0) throw new Error("no finished sessions");
    saveBarCache(symbol, bars);
  }
  const fields = scoutFieldsFromBars(bars, sessionDay);
  if (!fields) throw new Error("no fields");
  const lastDay = bars[bars.length - 1][0];
  const score = {
    rsi: fields.rsi,
    drawdownFromHigh: fields.drawdownFromHigh,
    momentum: fields.momentum,
    lastClose: fields.lastClose,
    lastDay,
  };
  if (fields.rangePosition != null && fields.volumeVsMedian != null) {
    score.rangePosition = fields.rangePosition;
    score.volumeVsMedian = fields.volumeVsMedian;
  }
  if (fields.tightRange != null) score.tightRange = fields.tightRange;
  if (fields.signalScore != null) score.signalScore = fields.signalScore;
  return { fromCache, score };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  ensureDirs();
  // Newest finished session on any scanned market; per-name bars use their own.
  const sessionDay = latestScoredSessionDay();
  const previous = readJson(overlayPath);
  const symbols = loadSymbols(args.limit);

  if (args.dryRun) {
    log(
      `dry-run sessionDay=${sessionDay} symbols=${symbols.length} ` +
        `covers=${overlayCoversLatestSession(previous, sessionDay, symbols.length)}`,
    );
    return 0;
  }

  if (args.publishOnly) {
    const covered = previous?.items ? Object.keys(previous.items).length : 0;
    if (covered === 0) {
      log("nothing to publish");
      return 2;
    }
    if (!acquireLock()) {
      log("skip — another scout-scores run is in progress");
      return 0;
    }
    try {
      await publishOverlay(previous, args.local);
      log(`published ${covered} names to D1 (${args.local ? "local" : "remote"})`);
      markBrief();
      return 0;
    } finally {
      releaseLock();
    }
  }

  if (
    args.ifStale &&
    overlayCoversLatestSession(previous, sessionDay, symbols.length)
  ) {
    if (!acquireLock()) {
      log("skip — another scout-scores run is in progress");
      return 0;
    }
    try {
      log(
        `tape already covers ${sessionDay} — refreshing filings only ` +
          `(${Object.keys(previous.items).length} names)`,
      );
      let refreshed;
      try {
        refreshed = await withFilingSignals({
          ...previous,
          asOf: new Date().toISOString(),
        });
      } catch (err) {
        log(
          `form4 pass failed — tape already published, kept last insider buys: ` +
            `${err instanceof Error ? err.message : err}`,
        );
        markBrief();
        return 0;
      }
      writeJson(overlayPath, refreshed);
      if (args.skipPublish) {
        log("skip publish (--skip-publish)");
        markBrief();
        return 0;
      }
      await publishOverlay(refreshed, args.local);
      log(`published filing refresh to D1 (${args.local ? "local" : "remote"})`);
      markBrief();
      return 0;
    } finally {
      releaseLock();
    }
  }

  if (!acquireLock()) {
    log("skip — another scout-scores run is in progress");
    return 0;
  }

  try {
    const started = Date.now();
    log(
      `start symbols=${symbols.length} sessionDay=${sessionDay} ` +
        `concurrency=${args.concurrency} ifStale=${args.ifStale}`,
    );
    const items = {};
    let ok = 0;
    let cached = 0;
    let failed = 0;
    const failures = [];
    await mapPool(symbols, args.concurrency, async (symbol) => {
      try {
        const result = await scoreSymbol(symbol);
        items[symbol] = result.score;
        ok += 1;
        if (result.fromCache) cached += 1;
        if (ok % 50 === 0) {
          log(`progress ${ok + failed}/${symbols.length} ok=${ok} fail=${failed}`);
        }
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : String(err);
        if (failures.length < 20) failures.push(`${symbol}: ${msg}`);
      }
    });

    const merged = mergeOverlays(previous, {
      asOf: new Date().toISOString(),
      sessionDay,
      items,
    });
    // Prices go out first with last night's insider buys carried over, so a
    // slow or failed SEC read (or the PC sleeping mid-crawl) never costs the
    // night's scores. The filing pass then publishes again on top.
    const scored = withCarriedFilingSignals(merged, previous);
    writeJson(overlayPath, scored);
    const covered = Object.keys(scored.items).length;
    log(
      `scored ok=${ok} cache=${cached} fail=${failed} merged=${covered} ` +
        `${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
    if (failures.length) log(`sample failures: ${failures.join(" | ")}`);
    if (ok / Math.max(1, symbols.length) < 0.8) {
      log(`warning — success rate ${(ok / Math.max(1, symbols.length)).toFixed(2)} (kept previous names where possible)`);
    }
    if (covered === 0) {
      log("nothing to publish");
      return 2;
    }
    if (args.skipPublish) {
      log("skip publish (--skip-publish)");
    } else {
      await publishOverlay(scored, args.local);
      log(`published ${covered} names to D1 (${args.local ? "local" : "remote"})`);
    }
    markBrief();

    try {
      const next = await withFilingSignals(scored);
      writeJson(overlayPath, next);
      if (!args.skipPublish) {
        await publishOverlay(next, args.local);
        log(`published filing refresh to D1 (${args.local ? "local" : "remote"})`);
      }
    } catch (err) {
      log(
        `form4 pass failed — kept last night's insider buys: ` +
          `${err instanceof Error ? err.message : err}`,
      );
    }
    return 0;
  } finally {
    releaseLock();
  }
}

const isEntry = Boolean(
  process.argv[1] &&
    pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

function runNodeScript(scriptName, extra) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [join(root, "scripts", scriptName), ...extra], {
      cwd: root,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    // The summary comes from stdout; stderr (warnings) is kept for a failed step only,
    // so a Node deprecation notice can no longer stand in for a step's result.
    let out = "";
    let err = "";
    child.stdout?.on("data", (chunk) => {
      out = (out + chunk.toString()).slice(-4000);
    });
    child.stderr?.on("data", (chunk) => {
      err = (err + chunk.toString()).slice(-4000);
    });
    child.on("error", (e) => resolvePromise({ code: 1, tail: e.message }));
    child.on("close", (code) => {
      const failed = (code ?? 1) !== 0;
      resolvePromise({ code: code ?? 1, tail: failed && err.trim() ? `${out}
${err}` : out });
    });
  });
}

function lastLine(text) {
  return text.trim().split(/\r?\n/).filter(Boolean).pop() || "no output";
}

async function runFollowups() {
  const plan = followupPlan(parseArgs(process.argv.slice(2)));
  if (plan.backtest) {
    log("12-month check");
    const back = await runNodeScript("scout-brief-backtest.mjs", plan.backtest);
    const line = lastLine(back.tail);
    if (back.code) log(`12-month check exit ${back.code} (brief still runs): ${line}`);
    else log(`12-month check ${line}`);
  }
  const brief = await runNodeScript("scout-brief.mjs", plan.brief);
  if (brief.code) log(`brief exit ${brief.code} (tape kept): ${lastLine(brief.tail)}`);
  else log("brief ok");
  if (plan.backtest) {
    // What each weekly verdict was worth against the index (published with the scan).
    const evidence = await runNodeScript("scout-candle-backtest.mjs", []);
    const line = lastLine(evidence.tail);
    if (evidence.code) log(`weekly evidence exit ${evidence.code} (scan still runs): ${line}`);
    else log(`weekly evidence ${line}`);
    // Whether selling a slice at a high RSI and buying back lower paid (decision card).
    const swing = await runNodeScript("scout-swing-backtest.mjs", []);
    const swingLine = lastLine(swing.tail);
    if (swing.code) log(`swing evidence exit ${swing.code} (scan still runs): ${swingLine}`);
    else log(`swing evidence ${swingLine}`);
    // The market scanner's list, confirmations, exits and conviction table.
    const scanner = await runNodeScript("scout-scanner-backtest.mjs", []);
    const scannerLine = lastLine(scanner.tail);
    if (scanner.code) log(`scanner evidence exit ${scanner.code} (scan still runs): ${scannerLine}`);
    else log(`scanner evidence ${scannerLine}`);
    // The scanner lab: log tonight's list for every scenario in the frozen record, then rescore it.
    const lab = await runNodeScript("scanner-lab.mjs", ["nightly"]);
    const labLine = lastLine(lab.tail);
    if (lab.code) log(`scanner lab exit ${lab.code} (scan still runs): ${labLine}`);
    else log(`scanner ${labLine}`);
    // The coin lab: Bitcoin and Ether trend rules, backtest and frozen nightly record.
    const coins = await runNodeScript("coin-lab.mjs", ["nightly"]);
    const coinLine = lastLine(coins.tail);
    if (coins.code) log(`coin lab exit ${coins.code} (scan still runs): ${coinLine}`);
    else log(coinLine);
  }
  const candle = await runNodeScript("scout-candle.mjs", plan.candle);
  if (candle.code) log(`candle exit ${candle.code} (tape kept): ${lastLine(candle.tail)}`);
  else log(`weekly scan ok: ${lastLine(candle.tail)}`);
}

if (isEntry) {
  main()
    .then(async (code) => {
      process.exitCode = code;
      if (!runBriefAfter) return;
      try {
        await runFollowups();
      } catch (err) {
        log(`brief failed (tape kept): ${err instanceof Error ? err.message : err}`);
      }
    })
    .catch((err) => {
      log(`fatal: ${err instanceof Error ? err.stack || err.message : err}`);
      releaseLock();
      process.exitCode = 1;
    });
}
