/**
 * Scanner lab: candidate ways of picking shares (scripts/lab/scenarios.mjs),
 * each backtested, logged live every night in a frozen record, and scored
 * later on prices nobody had seen when the list was made. Read
 * docs/SCANNER_LAB.md first.
 *
 *   node scripts/scanner-lab.mjs nightly        # log today's lists, then score (the nightly job)
 *   node scripts/scanner-lab.mjs log            # log today's lists only
 *   node scripts/scanner-lab.mjs score          # rescore the live record
 *   node scripts/scanner-lab.mjs backtest       # backtest every scenario on the cached history
 *   node scripts/scanner-lab.mjs report [id]    # plain-English summary (add --json for data)
 *   node scripts/scanner-lab.mjs note <id|lab> "text" [--by=name]
 *   node scripts/scanner-lab.mjs verify         # check the frozen record has not been edited
 *
 * Store (data/local-persist/scanner-lab/, mirrored to ../backups/scanner-lab/):
 * - log.jsonl: one line per scenario per session, append-only, each line
 *   carrying the hash of the line before it;
 * - notes.jsonl: dated notes on a scenario or the lab as a whole;
 * - backtests.json: each scenario version's backtest, kept as the prior the
 *   live record is judged against;
 * - scorecard.json: the live scores, rebuilt from the log each run.
 */

import { createHash } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureEngineBuilt } from "./lib/engine-build.mjs";
import { HOLDOUT_FROM, listEvidence, listProven, loadUniverse, quarterKey, seriesStats } from "./scout-scanner-backtest.mjs";
import { LIST_SIZE, SCENARIOS, chapterOf } from "./lab/scenarios.mjs";
import { contextFor, entryOutcomes, exitReader, featureReader, replay, replayScenario, sampleTrace, wholeQuarters } from "./lab/replay.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const labDir = join(root, "data", "local-persist", "scanner-lab");
const mirrorDir = join(root, "..", "backups", "scanner-lab");
const paths = {
  log: join(labDir, "log.jsonl"),
  notes: join(labDir, "notes.jsonl"),
  backtests: join(labDir, "backtests.json"),
  scorecard: join(labDir, "scorecard.json"),
  site: join(labDir, "site.json"),
};
const engineDist = join(root, "packages", "engine", "dist");

/** Numbers stored to 4 decimals: readable, and never mistaken for card numbers by the MCP redactor. */
export function rounded(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 10000) / 10000 : null;
  if (Array.isArray(value)) return value.map(rounded);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rounded(v)]));
  return value;
}

/** Quarters of live record before a verdict counts (agreed in advance). */
export const VERDICT_QUARTERS = 8;

const isEntry = Boolean(
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url,
);

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function readLines(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

/** sha256 of a log entry without its own hash. */
export function entryHash(entry) {
  const { hash: _h, ...rest } = entry;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
}

/**
 * Checks the chain: every line's hash matches its content, and each line
 * names the hash of the line before it.
 * @param {any[]} entries
 */
export function verifyChain(entries) {
  let prev = null;
  for (let k = 0; k < entries.length; k++) {
    const e = entries[k];
    if (e.prev !== prev) return { ok: false, at: k, reason: "chain broken: a line was removed, reordered or inserted" };
    if (entryHash(e) !== e.hash) return { ok: false, at: k, reason: "a line was edited after it was written" };
    prev = e.hash;
  }
  return { ok: true, lines: entries.length };
}

/** The entry to append, chained to the last line. */
export function chainedEntry(fields, last) {
  const entry = { ...fields, prev: last?.hash ?? null };
  return { ...entry, hash: entryHash(entry) };
}

function mirror() {
  try {
    mkdirSync(mirrorDir, { recursive: true });
    for (const p of Object.values(paths)) if (existsSync(p)) copyFileSync(p, join(mirrorDir, p.split(/[\\/]/).pop()));
  } catch {
    /* the mirror is a convenience; the store itself is the record */
  }
}

async function loadEngine() {
  ensureEngineBuilt(root);
  const engine = await import(pathToFileURL(join(engineDist, "index.js")).href);
  const signals = await import(pathToFileURL(join(engineDist, "dailySignals.js")).href);
  const divergence = await import(pathToFileURL(join(engineDist, "dailyDivergence.js")).href);
  return { engine, signals, divergence };
}

/**
 * Logs today's list for every scenario chapter not yet logged today. Each
 * scenario carries on from its own last logged list.
 */
export function logToday(u, entries, now = new Date(), exits = null) {
  const t = u.T - 1;
  const day = u.days[t];
  const feature = featureReader(u);
  const ranked = u.rankedOn(t);
  const rankOf = new Map(ranked.map((r) => [r.symbol, r]));
  const added = [];
  let last = entries[entries.length - 1] ?? null;
  for (const s of SCENARIOS) {
    const chapter = chapterOf(s);
    const mine = entries.filter((e) => e.chapter === chapter);
    const prior = mine[mine.length - 1];
    if (prior?.date === day) continue;
    const members = prior?.holdings.map((h) => h.symbol) ?? [];
    const ctx = contextFor(u, feature, t, members, exits);
    // A chapter carries its own quarter clock: a new quarter since its last line counts.
    if (prior && quarterKey(prior.date) !== quarterKey(day)) ctx.newQuarter = true;
    const next = s.decide(ctx).slice(0, LIST_SIZE);
    const holdings = next.map((symbol) => {
      const r = rankOf.get(symbol);
      const n = u.names.get(symbol);
      const i = n?.idx[t] ?? -1;
      return {
        symbol,
        rank: r?.rank ?? null,
        mom: r ? Math.round(r.mom * 10000) / 10000 : null,
        close: i >= 0 && n ? Math.round(n.index.tr[i] * 1e6) / 1e6 : null,
      };
    });
    const entry = chainedEntry(
      {
        date: day,
        chapter,
        scenario: s.id,
        version: s.version,
        holdings,
        joined: next.filter((x) => !members.includes(x)),
        left: members.filter((x) => !next.includes(x)),
        pool: ranked.length,
        loggedAt: now.toISOString(),
      },
      last,
    );
    added.push(entry);
    last = entry;
  }
  return added;
}

/** Plain-English verdict for a live record. */
export function liveVerdict(live) {
  if (!live || live.sessions === 0) return "Not started: no live record yet.";
  const weeks = Math.round(live.sessions / 5);
  if (live.wholeQuarters < 2) return `Too early to judge: ${weeks} weeks of live record. Three months of the market is mostly noise.`;
  const pct = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%`;
  const base = `Live for ${live.wholeQuarters} whole quarters: ${pct(live.netVsMarket)} against the market after costs, ahead in ${live.netWins} of ${live.wholeQuarters} quarters`;
  if (live.wholeQuarters < VERDICT_QUARTERS) {
    return `${base}. First read only; the agreed verdict comes after ${VERDICT_QUARTERS} quarters.`;
  }
  return live.t != null && live.t >= 2 && live.netVsMarket > 0
    ? `${base}. Proven live: an edge this steady is unlikely to be luck.`
    : live.netVsMarket > 0
      ? `${base}. Not proven: ahead, but not by enough to rule out luck.`
      : `${base}. Did not work live: demote it to "tried, didn't work".`;
}

/** Scores every chapter's live record by replaying its logged lists. */
export function scoreLive(u, entries, ticket = 5000) {
  const dayIndex = new Map(u.days.map((d, t) => [d, t]));
  /** @type {Record<string, any>} */
  const out = {};
  const chapters = [...new Set(entries.map((e) => e.chapter))];
  for (const chapter of chapters) {
    const mine = entries.filter((e) => e.chapter === chapter);
    const decisions = new Map(mine.map((e) => [e.date, e.holdings.map((h) => h.symbol)]));
    const first = mine.map((e) => dayIndex.get(e.date)).find((t) => t != null);
    if (first == null) {
      out[chapter] = { sessions: 0, note: "log dates are newer than the price cache" };
      continue;
    }
    const sim = replay(u, (t) => decisions.get(u.days[t]) ?? null, { from: first, ticket });
    const tot = sim.quarters.reduce(
      (a, q) => ({ port: a.port * q.port, avg: a.avg * q.avg, ix: a.ix * q.ix, net: a.net * q.net, days: a.days + q.days }),
      { port: 1, avg: 1, ix: 1, net: 1, days: 0 },
    );
    const whole = wholeQuarters(sim).quarters;
    const net = whole.map((q) => q.net - q.ix);
    const stats = seriesStats(net);
    out[chapter] = {
      since: mine[0].date,
      lastLogged: mine[mine.length - 1].date,
      sessions: tot.days,
      total: tot.port - 1,
      vsMarket: tot.port - tot.ix,
      vsAverageShare: tot.port - tot.avg,
      netVsMarket: tot.net - tot.ix,
      wholeQuarters: whole.length,
      netWins: stats.wins,
      t: stats.t,
      trades: sim.trades,
      // Weekly points: how far ahead of the market, after costs, since going live.
      curve: sampleTrace(sim.trace, 5),
      entries: entryOutcomes(u, sim.entries, ticket),
      holdings: mine[mine.length - 1].holdings.map((h) => h.symbol),
    };
    out[chapter].verdict = liveVerdict(out[chapter]);
  }
  return out;
}

/** Backtests every scenario on the cached history. */
export function backtestAll(u, ticket = 5000, exits = null) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const s of SCENARIOS) {
    const sim = replayScenario(u, s, { ticket, exits });
    const ev = listEvidence(wholeQuarters(sim));
    const sorted = [...wholeQuarters(sim).quarters.map((q) => q.port - q.avg)].sort((a, b) => a - b);
    out[chapterOf(s)] = {
      ...ev,
      proven: listProven(ev),
      worstEdge: sorted[0] ?? null,
      // Monthly points: how far ahead of the market, after costs, through the backtest.
      curve: sampleTrace(sim.trace, 21),
      asOf: new Date().toISOString(),
      holdoutFrom: HOLDOUT_FROM,
    };
  }
  return out;
}

const pct = (v) => (v == null ? "-" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%`);

/** Plain-English report for one scenario or all. */
export function report(filter) {
  const backtests = readJson(paths.backtests, {});
  const score = readJson(paths.scorecard, { chapters: {} });
  const notes = readLines(paths.notes);
  const placebo = backtests[chapterOf(SCENARIOS.find((s) => s.id === "placebo"))];
  const lines = [];
  for (const s of SCENARIOS) {
    if (filter && s.id !== filter) continue;
    const ch = chapterOf(s);
    const bt = backtests[ch];
    const live = score.chapters?.[ch];
    lines.push(`## ${s.name} (${ch})`);
    lines.push(`Why: ${s.hypothesis}`);
    lines.push(`Rules: ${s.rules}`);
    if (bt) {
      lines.push(
        `Backtest (${bt.from} on, ${bt.quarters} quarters): beat the average share by ${pct(bt.edge)} a quarter (median ${pct(bt.medianEdge)}, t ${bt.t?.toFixed(2) ?? "-"}), ` +
          `${pct(bt.net)} a quarter against the market after costs, ahead in ${bt.netWins} of ${bt.quarters}; worst quarter ${pct(bt.worstNet)}; ` +
          `since ${bt.holdoutFrom.slice(0, 4)} ${pct(bt.holdoutEdge)}; ${bt.tradesPerQuarter?.toFixed(1)} trades a quarter; ${bt.proven ? "passes the backtest test" : "does not pass the backtest test"}` +
          (placebo && s.id !== "placebo" ? `; random-10 placebo: ${pct(placebo.edge)} a quarter.` : "."),
      );
    } else lines.push("Backtest: not run yet (node scripts/scanner-lab.mjs backtest).");
    lines.push(`Live: ${live ? `${live.verdict} Since ${live.since}: ${pct(live.total)} in total, ${pct(live.vsMarket)} against the market. Holding ${live.holdings.join(", ") || "nothing"}.` : "not started."}`);
    const mine = notes.filter((n) => n.scenario === s.id);
    for (const n of mine) lines.push(`Note ${n.at.slice(0, 10)} (${n.by}): ${n.text}`);
    lines.push("");
  }
  if (!filter) {
    const lab = notes.filter((n) => n.scenario === "lab");
    if (lab.length) {
      lines.push("## Lab notes");
      for (const n of lab) lines.push(`${n.at.slice(0, 10)} (${n.by}): ${n.text}`);
    }
  }
  return lines.join("\n");
}

/**
 * What the website shows on its Labs page: each scenario's reasoning, its
 * backtest (with a curve thinned to about two points a quarter), its live
 * record and curve, and its latest notes. Published with the nightly scan.
 */
export function sitePayload(backtests, scorecard, notes) {
  const keep = (curve, step) => (curve ?? []).filter((_, k, a) => k % step === 0 || k === a.length - 1);
  return {
    asOf: scorecard?.asOf ?? new Date().toISOString(),
    rule: `Under 2 whole quarters live: too early. After ${VERDICT_QUARTERS} quarters: proven live, not proven, or didn't work.`,
    scenarios: SCENARIOS.map((s) => {
      const ch = chapterOf(s);
      const bt = backtests[ch];
      const live = scorecard?.chapters?.[ch];
      return rounded({
        id: s.id,
        version: s.version,
        name: s.name,
        hypothesis: s.hypothesis,
        rules: s.rules,
        control: s.id === "placebo" || s.id === "calm-momentum",
        backtest: bt
          ? {
              from: bt.from,
              quarters: bt.quarters,
              edge: bt.edge,
              median: bt.medianEdge,
              net: bt.net,
              netWins: bt.netWins,
              worstNet: bt.worstNet,
              holdoutEdge: bt.holdoutEdge,
              tradesPerQuarter: bt.tradesPerQuarter,
              proven: bt.proven,
              curve: keep(bt.curve, 2),
            }
          : null,
        live: live
          ? {
              since: live.since,
              sessions: live.sessions,
              total: live.total ?? null,
              vsMarket: live.vsMarket ?? null,
              netVsMarket: live.netVsMarket ?? null,
              wholeQuarters: live.wholeQuarters ?? 0,
              verdict: live.verdict,
              holdings: live.holdings ?? [],
              curve: live.curve ?? [],
            }
          : null,
        notes: notes
          .filter((n) => n.scenario === s.id)
          .slice(-3)
          .map((n) => ({ at: n.at.slice(0, 10), text: n.text })),
      });
    }),
  };
}

async function main() {
  const [cmd = "report", ...rest] = process.argv.slice(2);
  mkdirSync(labDir, { recursive: true });
  const ticketArg = rest.find((a) => a.startsWith("--ticket="));
  const ticket = ticketArg ? Number(ticketArg.slice(9)) : 5000;

  if (cmd === "note") {
    const [id, ...words] = rest.filter((a) => !a.startsWith("--"));
    const by = rest.find((a) => a.startsWith("--by="))?.slice(5) ?? "agent";
    if (!id || (id !== "lab" && !SCENARIOS.some((s) => s.id === id)) || words.length === 0) {
      console.log(`usage: note <${["lab", ...SCENARIOS.map((s) => s.id)].join("|")}> "text"`);
      return 2;
    }
    appendFileSync(paths.notes, `${JSON.stringify({ at: new Date().toISOString(), scenario: id, by, text: words.join(" ") })}\n`);
    mirror();
    console.log(`noted on ${id}`);
    return 0;
  }
  if (cmd === "verify") {
    const v = verifyChain(readLines(paths.log));
    console.log(v.ok ? `record intact: ${v.lines} lines` : `record NOT intact at line ${v.at + 1}: ${v.reason}`);
    return v.ok ? 0 : 1;
  }
  if (cmd === "report") {
    const id = rest.find((a) => !a.startsWith("--"));
    if (rest.includes("--json")) {
      console.log(
        JSON.stringify(
          {
            scenarios: SCENARIOS.map(({ decide: _d, ...s }) => ({ ...s, chapter: chapterOf(s) })),
            backtests: readJson(paths.backtests, {}),
            scorecard: readJson(paths.scorecard, {}),
            notes: readLines(paths.notes),
          },
          null,
          1,
        ),
      );
    } else console.log(report(id));
    return 0;
  }

  const { engine, signals, divergence } = await loadEngine();
  const started = Date.now();
  const u = loadUniverse(engine, signals, divergence, 0, { sizeFilter: true });
  const exits = exitReader(u, engine, join(root, "data", "local-persist", "scout-brief-bars"));
  // A new scenario or version gets its backtest (its prior) the first night it exists.
  const known = readJson(paths.backtests, {});
  const missingPrior = SCENARIOS.some((s) => !known[chapterOf(s)]);
  if (cmd === "backtest" || (cmd === "nightly" && missingPrior)) {
    const bt = backtestAll(u, ticket, exits);
    const kept = readJson(paths.backtests, {});
    writeFileSync(paths.backtests, `${JSON.stringify(rounded({ ...kept, ...bt }), null, 1)}\n`);
    for (const [ch, ev] of Object.entries(bt)) {
      console.log(`${ch}: edge ${pct(ev.edge)}/qtr t ${ev.t?.toFixed(2) ?? "-"} median ${pct(ev.medianEdge)} net ${pct(ev.net)} holdout ${pct(ev.holdoutEdge)} trades/qtr ${ev.tradesPerQuarter?.toFixed(1)} ${ev.proven ? "PASSES" : "-"}`);
    }
  }
  const entries = readLines(paths.log);
  const chain = verifyChain(entries);
  if (!chain.ok) throw new Error(`frozen record broken at line ${chain.at + 1}: ${chain.reason}`);
  let added = [];
  if (cmd === "log" || cmd === "nightly") {
    added = logToday(u, entries, new Date(), exits);
    for (const e of added) appendFileSync(paths.log, `${JSON.stringify(e)}\n`);
  }
  if (cmd === "score" || cmd === "nightly" || cmd === "log") {
    const all = [...entries, ...added];
    writeFileSync(paths.scorecard, `${JSON.stringify({ asOf: new Date().toISOString(), priceCacheTo: u.days[u.T - 1], chapters: rounded(scoreLive(u, all, ticket)) }, null, 1)}\n`);
  }
  writeFileSync(paths.site, `${JSON.stringify(sitePayload(readJson(paths.backtests, {}), readJson(paths.scorecard, {}), readLines(paths.notes)))}
`);
  mirror();
  // Last line is what the nightly log keeps.
  console.log(`lab: logged ${added.length} lists for ${u.days[u.T - 1]}, ${SCENARIOS.length} scenarios, record ${entries.length + added.length} lines; ${Math.round((Date.now() - started) / 1000)}s`);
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
