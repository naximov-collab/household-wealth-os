/**
 * Does "sell a slice when daily RSI is high, buy it back when it cools" pay?
 *
 * For every cached name (ten years of daily bars, scout-brief-bars) and a small
 * grid of rules, every completed swing is replayed with the engine's
 * swingRuleHistory: gain = sell price / buy-back price − 1 − HL round trip, so a
 * positive number means more shares than before.
 *
 * Per rule, swings are grouped by the quarter they started in and tested across
 * quarters (lib/backtest-stats.mjs): the rule counts as evidence only with a t
 * of at least 2 and the earlier and later halves both positive. Per name the
 * file keeps cases, mean gain and win rate, so the decision card can quote a
 * holding's own history.
 *
 *   node scripts/scout-swing-backtest.mjs            # all cached names
 *   node scripts/scout-swing-backtest.mjs --limit=80
 *
 * Writes data/local-persist/scout-swing-evidence.json; scout-candle.mjs
 * publishes it (held names only) with the weekly scan.
 */

import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cohortStats, evidenceSummary, roundTripCost } from "./lib/backtest-stats.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const persistDir = join(root, "data", "local-persist");
const barsDir = join(persistDir, "scout-brief-bars");
const outPath = join(persistDir, "scout-swing-evidence.json");
const engineDist = join(root, "packages", "engine", "dist", "swingRule.js");

/** The rules measured. The decision card treats any other setting as untested. */
export const SWING_GRID = [65, 70, 75, 80].flatMap((sellRsi) =>
  [40, 50].map((backRsi) => ({ sellRsi, backRsi, maxDays: 60 })),
);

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

function quarterOf(day) {
  const m = Number(day.slice(5, 7));
  return `${day.slice(0, 4)}-Q${Math.ceil(m / 3)}`;
}

const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);

/**
 * One name's summary for one rule: [cases, mean gain, win rate].
 * @param {Array<{ gain: number }>} trades
 */
export function nameSummary(trades) {
  if (trades.length === 0) return [0, null, null];
  const mean = trades.reduce((a, t) => a + t.gain, 0) / trades.length;
  const win = trades.filter((t) => t.gain > 0).length / trades.length;
  return [trades.length, r4(mean), r4(win)];
}

/**
 * The rule's evidence across all names.
 * @param {Array<{ cohort: string, x: number }>} samples
 */
export function ruleEvidence(samples) {
  const summary = evidenceSummary(cohortStats(samples), "above");
  const win = samples.length > 0 ? samples.filter((s) => s.x > 0).length / samples.length : null;
  return { ...summary, win: r4(win) };
}

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.slice(8)) : 0;
  ensureEngine();
  const engine = await import(pathToFileURL(engineDist).href);
  const files = existsSync(barsDir)
    ? readdirSync(barsDir).filter((n) => n.endsWith(".json") && n !== "tickers.json")
    : [];
  const picked =
    limit > 0
      ? files.filter((_, i) => i % Math.max(1, Math.floor(files.length / limit)) === 0).slice(0, limit)
      : files;
  /** @type {Map<string, Array<{ cohort: string, x: number }>>} */
  const byRule = new Map();
  /** @type {Record<string, Record<string, unknown[]>>} */
  const names = {};
  let count = 0;
  for (const file of picked) {
    const doc = readJson(join(barsDir, file));
    if (!doc?.bars?.length || doc.bars.length < 100) continue;
    const symbol = String(doc.symbol ?? file.replace(/\.json$/i, "")).toUpperCase();
    const cost = roundTripCost(symbol);
    count += 1;
    for (const rule of SWING_GRID) {
      const key = engine.swingRuleKey(rule);
      const trades = engine.swingRuleHistory(doc.bars, rule, cost);
      const list = byRule.get(key) ?? [];
      for (const t of trades) list.push({ cohort: quarterOf(t.sellDay), x: t.gain });
      byRule.set(key, list);
      (names[symbol] ??= {})[key] = nameSummary(trades);
    }
  }
  /** @type {Record<string, object>} */
  const rules = {};
  for (const [key, samples] of byRule) rules[key] = ruleEvidence(samples);
  const doc = {
    asOf: new Date().toISOString(),
    names: count,
    rules,
    byName: names,
    caveat: "Today's universe leaves out companies that failed or were delisted.",
  };
  writeFileSync(outPath, `${JSON.stringify(doc)}\n`);
  for (const [key, ev] of Object.entries(rules)) console.log(`swing ${key}: ${JSON.stringify(ev)}`);
  const passed = Object.entries(rules).filter(([, ev]) => ev.open).map(([key]) => key);
  console.log(`names ${count}, swing rules that paid after costs: ${passed.length ? passed.join(", ") : "none"}`);
  return count > 0 ? 0 : 2;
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
