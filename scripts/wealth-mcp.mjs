/**
 * Read-only AI access to the household data, for Claude Code on this PC.
 *
 * A local MCP server over stdin/stdout: no port, no new web endpoint, no new
 * Cloudflare credential. It reads the encrypted household copy from D1 with
 * fixed SELECT statements through this PC's signed-in wrangler, decrypts it
 * in memory with the household key, and answers a few read-only tools.
 * Nothing is written to D1, and no plaintext is written to disk.
 *
 * The household key is kept DPAPI-protected (only this Windows user can open
 * it) in %APPDATA%\WealthOS\household-dek.dpapi. Alex stores it once with
 * scripts/wealth-mcp-setup.ps1; this file never accepts a key as an argument.
 *
 *   node scripts/wealth-mcp.mjs            MCP server (Claude Code starts it)
 *   node scripts/wealth-mcp.mjs --check    test the stored key: pass / fail only
 *   add --local to read the local test database instead (test key from
 *   WEALTH_MCP_TEST_DEK; refused without --local).
 */

import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import {
  HOUSEHOLD_SQL,
  SERVER_STATE_SQL,
  decryptHouseholdEnvelope,
  holdingsTable,
  latestValuations,
  readSectionPage,
  redact,
  rowsFromWranglerJson,
  sectionsOverview,
} from "./lib/household-read.mjs";
import {
  REFERENCE_FILES,
  REGISTRY_SQL,
  SCOUT_SQL,
  cleanSymbol,
  decodeBars,
  decodeBrief,
  decodeCandle,
  decodeOverlay,
  pageJson,
  seedIndex,
  symbolSql,
} from "./lib/market-read.mjs";

const VERSION = "1.1.0";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appData = process.env.APPDATA ?? join(process.env.USERPROFILE ?? ".", "AppData", "Roaming");
const stateDir = join(appData, "WealthOS");
const keyPath = join(stateDir, "household-dek.dpapi");
const auditPath = join(stateDir, "ai-access.log");
const args = new Set(process.argv.slice(2));
const LOCAL = args.has("--local");
const CACHE_MS = 60_000;

const log = (line) => process.stderr.write(`[wealth-mcp] ${line}\n`);

function audit(tool, detail = "") {
  // Names only: never figures or text from the data.
  try {
    mkdirSync(stateDir, { recursive: true });
    appendFileSync(auditPath, `${new Date().toISOString()}\t${tool}\t${detail}\n`);
  } catch {
    /* auditing must not break a read */
  }
}

function run(cmd, cmdArgs, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], ...opts });
    let out = "";
    let err = "";
    child.stdout.on("data", (c) => (out += c));
    child.stderr.on("data", (c) => (err += c));
    const timer = setTimeout(() => child.kill(), opts.timeoutMs ?? 90_000);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else {
        // wrangler --json reports SQL errors on stdout as {"error":{"text":"…"}}.
        const sqlErr = /"text":\s*"([^"]{1,300})"/.exec(out)?.[1];
        reject(new Error(sqlErr ?? (err.trim().split("\n").slice(-2).join(" ") || `exit ${code}`)));
      }
    });
  });
}

function wranglerJs() {
  const p = [
    join(root, "node_modules", "wrangler", "bin", "wrangler.js"),
    join(root, "packages", "api", "node_modules", "wrangler", "bin", "wrangler.js"),
  ].find((x) => existsSync(x));
  if (!p) throw new Error("wrangler is not installed (run npm install in the app folder).");
  return p;
}

/** One database call at a time: parallel wrangler runs trip over each other. */
let d1Queue = Promise.resolve();
function d1Rows(sql) {
  const next = d1Queue.then(() => d1RowsNow(sql));
  d1Queue = next.catch(() => {});
  return next;
}

/** One fixed SELECT through wrangler. Statements come only from household-read.mjs. */
async function d1RowsNow(sql) {
  const out = await run(
    process.execPath,
    [wranglerJs(), "d1", "execute", "wealth-os", LOCAL ? "--local" : "--remote", "--json", "--command", sql],
    { cwd: join(root, "packages", "api") },
  );
  const rows = rowsFromWranglerJson(out);
  if (!rows) throw new Error("Could not read the database answer.");
  return rows;
}

/** The household key: DPAPI file for real data, test variable only with --local. */
async function householdKey() {
  if (LOCAL) {
    if (!process.env.WEALTH_MCP_TEST_DEK) throw new Error("--local needs WEALTH_MCP_TEST_DEK (the test key).");
    return process.env.WEALTH_MCP_TEST_DEK;
  }
  if (!existsSync(keyPath)) {
    throw new Error(
      "No household key stored yet. Run in PowerShell: powershell -ExecutionPolicy Bypass -File scripts\\wealth-mcp-setup.ps1",
    );
  }
  // DPAPI (CurrentUser): only this Windows account can open the file.
  const script =
    "$ErrorActionPreference='Stop';" +
    `$s = Get-Content -Raw -LiteralPath '${keyPath.replace(/'/g, "''")}' | ConvertTo-SecureString;` +
    "$b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);" +
    "try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) }" +
    " finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }";
  return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { timeoutMs: 30_000 });
}

let cache = null;
let loading = null;
function household() {
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.file);
  // Calls that arrive together share one read.
  loading ??= loadHousehold().finally(() => {
    loading = null;
  });
  return loading;
}

async function loadHousehold() {
  const keyHex = await householdKey(); // fail fast, before any database read
  const rows = await d1Rows(HOUSEHOLD_SQL);
  if (!rows[0]?.payload) throw new Error("The household store is empty.");
  const file = await decryptHouseholdEnvelope(keyHex, JSON.parse(rows[0].payload));
  cache = { at: Date.now(), file };
  return file;
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOLS = [
  {
    name: "wealth_overview",
    description:
      "Start here. When the household data was last saved and by which device, every saved section with its size and list lengths, the HL portfolio totals as last priced, and the latest monthly valuation per area (equity, private, crypto, property). Figures are the ones the website saved; nothing is recalculated.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "Household overview", ...READ_ONLY },
  },
  {
    name: "wealth_holdings",
    description:
      "Open HL holdings as the website has them: owner, account, holding, price ticker override, quantity, cost and the stored £ value, plus which lines have no value (usually a ticker the price source does not know).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "Holdings", ...READ_ONLY },
  },
  {
    name: "wealth_section",
    description:
      "One saved section as JSON (for example wealth-os-crypto-v1, wealth-os-cashflow-v1, wealth-os-tax-v1), in pages of about 40,000 characters. Bank identifiers and emails are masked. Use wealth_overview for the section names; pass nextOffset to read on.",
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", description: "Section name from wealth_overview." },
        offset: { type: "integer", minimum: 0, description: "Character offset; 0 or nextOffset." },
      },
      required: ["section"],
      additionalProperties: false,
    },
    annotations: { title: "Read a section", ...READ_ONLY },
  },
  {
    name: "wealth_server_state",
    description:
      "Server-side state (no household values): every ticker the site tracks with its role (held, watch, closed, benchmark), price-alert rules, the last 100 alerts, which holdings have had a trend-broken alert, which tickers have a daily price tape and when it was refreshed, and when the nightly scan last published.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "Server state", ...READ_ONLY },
  },
  {
    name: "wealth_scout",
    description:
      "The Ideas (Scout) data the site shows. part=summary (default): dates, counts per weekly verdict, held names with an add/wait/exit verdict, the brief's gates, and the 25 highest tape scores. part=weekly: the weekly candle scan (verdict, weekly RSI, 8-week return, distance from the 3-year high) for every listed name. part=brief: the retirement brief (income / growth picks, every held line with valuation band and cheap price). part=scores: nightly tape scores for ~1,100 names (RSI, drawdown, 6-month momentum, last close, tape score, insider buys), best first. Filter with symbol or kind (weekly only); page with offset.",
    inputSchema: {
      type: "object",
      properties: {
        part: { type: "string", enum: ["summary", "weekly", "brief", "scores"] },
        symbol: { type: "string", description: "Only this ticker, e.g. TSLA or OCDO.L." },
        kind: {
          type: "string",
          description: "weekly only: turned, rebound, divergence, flag, stretched, distribution, broken, above, bounce, quiet.",
        },
        offset: { type: "integer", minimum: 0 },
      },
      additionalProperties: false,
    },
    annotations: { title: "Ideas (Scout) data", ...READ_ONLY },
  },
  {
    name: "wealth_market",
    description:
      "Everything the site holds on one ticker: its role (held / watch / closed), the daily price tape (last N sessions, default 60, up to 400), instrument details, price-alert rules and fired alerts, its weekly-scan verdict, nightly tape score, brief line, and universe / fundamentals entries.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "Ticker as the site uses it, e.g. TSLA, OCDO.L, BTC-GBP." },
        days: { type: "integer", minimum: 1, maximum: 400 },
      },
      required: ["symbol"],
      additionalProperties: false,
    },
    annotations: { title: "One ticker", ...READ_ONLY },
  },
  {
    name: "wealth_reference",
    description:
      "Reference data the site ships for Scout: universe (the ~1,200 scanned names with index sets, growth and quality), curated (hand-picked list), fundamentals (US annual figures), smartMoney (13F managers), insiders (Form 4 window), events (earnings / market dates), fundValuations (fund valuation history). Filter by symbol; page with offset.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", enum: Object.keys(REFERENCE_FILES) },
        symbol: { type: "string" },
        offset: { type: "integer", minimum: 0 },
      },
      required: ["file"],
      additionalProperties: false,
    },
    annotations: { title: "Reference data", ...READ_ONLY },
  },
  {
    name: "wealth_scanner_lab",
    description:
      "The scanner lab: candidate ways of picking about 10 shares (scenarios), each with its reasoning and rules, its backtest on 2017 onwards, its live record from the frozen nightly log (scored on prices nobody had seen when the list was made), the current holdings, and dated notes. part=summary (default, plain English), scenarios, backtests, scorecard, notes, log (the frozen record; page with offset). Filter by scenario id. Desktop data, refreshed nightly; how to add a scenario or a note: docs/SCANNER_LAB.md.",
    inputSchema: {
      type: "object",
      properties: {
        part: { type: "string", enum: ["summary", "scenarios", "backtests", "scorecard", "notes", "log"] },
        scenario: { type: "string", description: "Scenario id, e.g. mom10, big-winner, placebo." },
        offset: { type: "integer", minimum: 0 },
      },
      additionalProperties: false,
    },
    annotations: { title: "Scanner lab", ...READ_ONLY },
  },
];

const dataDir = join(root, "packages", "api", "data");
const refCache = new Map();
function reference(name) {
  if (!refCache.has(name)) refCache.set(name, JSON.parse(readFileSync(join(dataDir, REFERENCE_FILES[name]), "utf8")));
  return refCache.get(name);
}

let scoutCache = null;
async function scoutRow() {
  if (scoutCache && Date.now() - scoutCache.at < 5 * 60_000) return scoutCache.row;
  const [row] = await d1Rows(SCOUT_SQL);
  if (!row) throw new Error("The nightly scan has not published yet.");
  scoutCache = { at: Date.now(), row };
  return row;
}

async function heldSet() {
  const rows = await d1Rows(REGISTRY_SQL.symbols);
  return new Set(rows.filter((r) => r.source === "held").map((r) => r.symbol));
}

function page(rows, offset, size = 150) {
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  return { total: rows.length, offset: start, nextOffset: start + size < rows.length ? start + size : null, rows: rows.slice(start, start + size) };
}

async function scoutTool(input) {
  const part = input?.part ?? "summary";
  const symbol = input?.symbol ? cleanSymbol(input.symbol) : null;
  const { names } = seedIndex(reference("universe"));
  const row = await scoutRow();
  const held = await heldSet();
  const weekly = decodeCandle(row.candle, names, held);
  const meta = { overlayAsOf: row.as_of, sessionDay: row.session_day, publishedAt: row.updated_at, weeklyAsOf: weekly?.asOf ?? null };
  if (part === "weekly") {
    let rows = weekly?.rows ?? [];
    if (symbol) rows = rows.filter((r) => r.symbol === symbol);
    if (input?.kind) rows = rows.filter((r) => r.kind === String(input.kind));
    return { ...meta, scanned: weekly?.scanned ?? null, ...page(rows, input?.offset) };
  }
  if (part === "brief") {
    const brief = decodeBrief(row.brief, names);
    if (brief && symbol) {
      for (const k of ["income", "growth", "held"]) brief[k] = brief[k].filter((r) => r.symbol === symbol);
    }
    return { ...meta, brief };
  }
  if (part === "scores") {
    const overlay = decodeOverlay(row.payload, names);
    const rows = symbol ? overlay.rows.filter((r) => r.symbol === symbol) : overlay.rows;
    return { ...meta, ...page(rows, input?.offset) };
  }
  const counts = {};
  for (const r of weekly?.rows ?? []) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
  const brief = decodeBrief(row.brief, names);
  const overlay = decodeOverlay(row.payload, names);
  return {
    ...meta,
    weekly: {
      scanned: weekly?.scanned ?? null,
      listed: weekly?.rows.length ?? 0,
      countsByVerdict: counts,
      heldWithVerdict: (weekly?.rows ?? []).filter((r) => r.held && !["quiet", "above", "bounce"].includes(r.kind)),
      heldQuiet: (weekly?.rows ?? []).filter((r) => r.held && ["quiet", "above", "bounce"].includes(r.kind)).map((r) => r.symbol),
    },
    brief: brief
      ? { asOf: brief.asOf, gates: brief.gates, income: brief.income.length, growth: brief.growth.length, held: brief.held.length }
      : null,
    tape: { names: overlay.rows.length, topByScore: overlay.rows.filter((r) => r.tapeScore != null).slice(0, 25) },
    more: "part=weekly | brief | scores for the full lists; wealth_market for one ticker.",
  };
}

async function marketTool(input) {
  const symbol = cleanSymbol(input?.symbol);
  const q = symbolSql(symbol);
  const { names, bySymbol } = seedIndex(reference("universe"));
  const [registry] = await d1Rows(q.registry);
  const [bars] = await d1Rows(q.bars);
  const [instrument] = await d1Rows(q.instrument);
  const alertRules = await d1Rows(q.alertRules);
  const alerts = await d1Rows(q.alerts);
  const row = await scoutRow();
  const held = await heldSet();
  const fItems = reference("fundamentals")?.items;
  const fundamentals = Array.isArray(fItems) ? (fItems.find((x) => x?.symbol === symbol) ?? null) : null;
  return {
    symbol,
    name: names.get(symbol) ?? instrument?.name ?? null,
    role: registry?.source ?? "not tracked",
    instrument: instrument ?? null,
    universe: bySymbol.get(symbol) ?? null,
    fundamentals,
    weekly: decodeCandle(row.candle, names, held)?.rows.find((r) => r.symbol === symbol) ?? null,
    tapeScore: decodeOverlay(row.payload, names).rows.find((r) => r.symbol === symbol) ?? null,
    brief:
      (() => {
        const b = decodeBrief(row.brief, names);
        return b ? [...b.income, ...b.growth, ...b.held].filter((r) => r.symbol === symbol) : [];
      })(),
    alertRules,
    alerts,
    dailyTape: bars
      ? { currency: bars.currency, refreshed: bars.updated_at, sessions: decodeBars(bars.series, input?.days ?? 60) }
      : null,
  };
}

/** The scanner lab's store, read from the desktop files the nightly job writes. */
async function scannerLab(input) {
  const labDir = join(root, "data", "local-persist", "scanner-lab");
  const lab = await import(new URL("./scanner-lab.mjs", import.meta.url).href);
  const { SCENARIOS, chapterOf } = await import(new URL("./lab/scenarios.mjs", import.meta.url).href);
  const part = input.part ?? "summary";
  const id = typeof input.scenario === "string" ? input.scenario.trim() : "";
  const readJsonFile = (name, fallback) => {
    try {
      return JSON.parse(readFileSync(join(labDir, name), "utf8"));
    } catch {
      return fallback;
    }
  };
  const readLinesFile = (name) =>
    existsSync(join(labDir, name))
      ? readFileSync(join(labDir, name), "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
      : [];
  const chapters = new Set(SCENARIOS.filter((s) => !id || s.id === id).map(chapterOf));
  const pick = (obj) => Object.fromEntries(Object.entries(obj ?? {}).filter(([k]) => !id || chapters.has(k)));
  if (part === "summary") return { report: lab.report(id || undefined) };
  if (part === "scenarios") {
    return SCENARIOS.filter((s) => !id || s.id === id).map(({ decide: _d, ...s }) => ({ ...s, chapter: chapterOf(s) }));
  }
  if (part === "backtests") return pick(readJsonFile("backtests.json", {}));
  if (part === "scorecard") {
    const sc = readJsonFile("scorecard.json", {});
    return { ...sc, chapters: pick(sc.chapters) };
  }
  if (part === "notes") return readLinesFile("notes.jsonl").filter((n) => !id || n.scenario === id || n.scenario === "lab");
  const log = readLinesFile("log.jsonl").filter((e) => !id || e.scenario === id);
  const offset = Math.max(0, Number(input.offset) || 0);
  return { lines: log.length, chain: lab.verifyChain(readLinesFile("log.jsonl")), offset, entries: log.slice(offset, offset + 50), nextOffset: offset + 50 < log.length ? offset + 50 : null };
}

async function callTool(name, input) {
  if (name === "wealth_scanner_lab") {
    audit(name);
    return scannerLab(input);
  }
  if (name === "wealth_overview") {
    audit(name);
    const file = await household();
    const h = holdingsTable(file);
    return {
      savedAt: file.updatedAt,
      savedByDevice: file.lastClientId,
      portfolio: {
        pricesAsOf: h.pricesAsOf,
        openLines: h.openLines,
        totalValueGbp: h.totalValueGbp,
        totalCostGbp: h.totalCostGbp,
        linesWithoutValue: h.linesWithoutValue,
      },
      latestValuations: latestValuations(file),
      sections: sectionsOverview(file),
    };
  }
  if (name === "wealth_holdings") {
    audit(name);
    return holdingsTable(await household());
  }
  if (name === "wealth_section") {
    const section = String(input?.section ?? "");
    audit(name, section);
    const page = readSectionPage(await household(), section, input?.offset ?? 0);
    if (page.error) throw new Error(page.error);
    return page;
  }
  if (name === "wealth_server_state") {
    audit(name);
    const names = ["symbolCounts", "heldTickers", "recentAlerts", "nightlyScan"];
    const out = {};
    for (const [i, sql] of SERVER_STATE_SQL.entries()) out[names[i]] = await d1Rows(sql);
    out.heldTickers = out.heldTickers.map((r) => r.symbol);
    out.nightlyScan = out.nightlyScan[0] ?? null;
    const symbols = await d1Rows(REGISTRY_SQL.symbols);
    out.trackedTickers = {};
    for (const r of symbols) (out.trackedTickers[r.source] ??= []).push(r.symbol);
    out.alertRules = await d1Rows(REGISTRY_SQL.alertRules);
    out.recentAlerts = await d1Rows(REGISTRY_SQL.alerts);
    out.trendBrokenNotified = await d1Rows(REGISTRY_SQL.brokenNotified);
    out.dailyTape = (await d1Rows(REGISTRY_SQL.tapeCoverage)).map((r) => ({
      symbol: r.symbol,
      currency: r.currency,
      refreshed: r.updated_at,
      kb: Math.round(r.bytes / 1024),
    }));
    return out;
  }
  if (name === "wealth_scout") {
    audit(name, String(input?.part ?? "summary"));
    return scoutTool(input);
  }
  if (name === "wealth_market") {
    audit(name, String(input?.symbol ?? ""));
    return marketTool(input);
  }
  if (name === "wealth_reference") {
    const file = String(input?.file ?? "");
    audit(name, file);
    if (!REFERENCE_FILES[file]) throw new Error(`Unknown file ${file}. Use one of: ${Object.keys(REFERENCE_FILES).join(", ")}.`);
    return { file, ...pageJson(reference(file), { symbol: input?.symbol, offset: input?.offset }) };
  }
  throw new Error(`Unknown tool ${name}`);
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handle(msg) {
  const { id, method, params } = msg;
  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "wealth-os", version: VERSION },
        instructions:
          "Read-only view of everything Wealth OS holds (what finances.example.com shows). Household figures: wealth_overview first, then wealth_holdings and wealth_section for any saved section (imports, crypto, cash flow, tax, decisions…). Ideas / Scout: wealth_scout. One ticker in full: wealth_market. Scout reference lists: wealth_reference. Scanner lab (scenarios, backtests, live record, notes): wealth_scanner_lab. Server lists and alerts: wealth_server_state. There are no write tools. Figures are the website's saved values with their dates; treat them as private.",
      },
    });
  }
  if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
  if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  if (method === "tools/call") {
    try {
      const data = await callTool(params?.name, params?.arguments ?? {});
      return send({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: redact(JSON.stringify(data, null, 1)) }] },
      });
    } catch (e) {
      return send({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true },
      });
    }
  }
  if (id !== undefined && id !== null) {
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
  // Notifications (notifications/initialized, cancelled …) need no answer.
}

async function check() {
  try {
    const file = await household();
    console.log(`Key OK: opened the household data (${Object.keys(file.bags).length} sections, saved ${file.updatedAt}).`);
    return 0;
  } catch (e) {
    console.log(`Key check failed: ${e instanceof Error ? e.message : e}`);
    return 1;
  }
}

if (args.has("--check")) {
  check().then((code) => (process.exitCode = code));
} else {
  log(`ready (${LOCAL ? "local test database" : "household store"}, read-only)`);
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
    handle(msg).catch((e) => log(`handler error: ${e instanceof Error ? e.message : e}`));
  });
}
