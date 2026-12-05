/**
 * Dated Form 4 buys. Pure gates and the tape-score contribution. No network.
 * The desktop job publishes a row only when the Form 4 gate passes.
 * First-time 13F helpers stay for the backtest that dropped that signal.
 */

import { rebuildSignalScore } from "./scout-tape-fields.mjs";

export const INSIDER_WINDOW_DAYS = 21;
export const FILING_ASOF_MAX_DAYS = 7;

/** Wire codes. Unknown codes are omitted. */
const MANAGER_LABELS = {
  BRK: "Berkshire",
  ARK: "ARK",
  BG: "Baillie Gifford",
};

export function ymd(value) {
  if (value == null) return null;
  const s = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export function addDays(day, days) {
  const base = ymd(day);
  if (!base) return null;
  const [y, m, d] = base.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Whole calendar days from earlier to later. Null when either day is junk. */
export function daysBetween(earlier, later) {
  const a = ymd(earlier);
  const b = ymd(later);
  if (!a || !b) return null;
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * The insider list hides entirely when the job stamp is missing or older
 * than 7 days. A future stamp is not treated as fresh.
 */
export function filingAsOfFresh(asOf, today) {
  const age = daysBetween(ymd(asOf), ymd(today));
  if (age == null) return false;
  return age >= 0 && age <= FILING_ASOF_MAX_DAYS;
}

/**
 * Weakest real pass (one buyer, one open-market purchase) is 1.
 * More buyers add up to 2, more purchases add up to 1.
 */
export function insiderContribution(buyerCount, purchaseCount) {
  const buyers = Math.min(4, Math.max(1, buyerCount));
  const purchases = Math.min(4, Math.max(1, purchaseCount));
  const buyerExtra = ((buyers - 1) / 3) * 2;
  const purchaseExtra = (purchases - 1) / 3;
  return 1 + buyerExtra + purchaseExtra;
}

/** Weakest pass is one manager. Each further manager on the same name adds 1, capped at 3. */
export function firstTime13fContribution(managerCount) {
  const n = Math.min(3, Math.max(1, managerCount));
  return n;
}

function finiteCount(n) {
  const v = Number(n);
  if (!Number.isInteger(v) || v < 1) return null;
  return v;
}

/**
 * One symbol's open-market Form 4 cluster inside the 21-day window.
 * Returns null when the filing is missing, not open-market, or outside the window.
 * @param {{ symbol?: string, lastFileDate?: string, buyerCount?: number, purchaseCount?: number, inUniverse?: boolean }} row
 * @param {{ asOf?: string }} ctx
 */
export function passInsider(row, ctx) {
  const asOf = ymd(ctx?.asOf);
  if (!asOf) return null;
  if (!row || row.inUniverse === false) return null;
  const symbol = String(row.symbol ?? "").trim().toUpperCase();
  if (!symbol) return null;
  const lastFileDate = ymd(row.lastFileDate);
  if (!lastFileDate) return null;
  const age = daysBetween(lastFileDate, asOf);
  if (age == null || age < 0 || age > INSIDER_WINDOW_DAYS) return null;
  const buyerCount = finiteCount(row.buyerCount);
  const purchaseCount = finiteCount(row.purchaseCount);
  if (buyerCount == null || purchaseCount == null) return null;
  return {
    symbol,
    lastFileDate,
    buyerCount,
    purchaseCount,
    cluster: buyerCount >= 2 && purchaseCount >= 2,
    contribution: insiderContribution(buyerCount, purchaseCount),
  };
}

/**
 * A name present in this filing and absent from the stored prior filing.
 * No prior snapshot publishes nothing — the caller passes `hadPrior`.
 * @param {{ symbol?: string, manager?: string, filed?: string, period?: string, inUniverse?: boolean, hadPrior?: boolean, weight?: number }} row
 */
export function passFirstTime13f(row) {
  if (!row || row.hadPrior !== true) return null;
  if (row.inUniverse === false) return null;
  const symbol = String(row.symbol ?? "").trim().toUpperCase();
  const manager = String(row.manager ?? "").trim().toUpperCase();
  if (!symbol || !MANAGER_LABELS[manager]) return null;
  const filed = ymd(row.filed);
  const period = ymd(row.period);
  if (!filed || !period) return null;
  const weight = Number(row.weight);
  if (!Number.isFinite(weight)) return null;
  return { symbol, manager, filed, period };
}

/**
 * Symbols in `current` whose CUSIP and resolved ticker were both absent
 * from the prior filing. Without a prior filing, returns nothing.
 * @param {{ cusips?: string[], symbols?: string[] } | null | undefined} prior
 * @param {Array<{ cusip?: string, symbol?: string | null, weight?: number }>} holdings
 * @param {{ manager: string, filed?: string, period?: string }} meta
 * @param {Set<string>} universe
 */
export function firstTimesBetween(prior, holdings, meta, universe) {
  if (!prior || !Array.isArray(prior.cusips) || !Array.isArray(prior.symbols)) {
    return [];
  }
  const filed = ymd(meta?.filed);
  const period = ymd(meta?.period);
  const manager = String(meta?.manager ?? "").trim().toUpperCase();
  if (!filed || !period || !MANAGER_LABELS[manager]) return [];
  const priorCusip = new Set(prior.cusips.map((c) => String(c).toUpperCase()));
  const priorSymbol = new Set(
    prior.symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean),
  );
  const seen = new Set();
  const out = [];
  for (const holding of holdings ?? []) {
    const cusip = String(holding?.cusip ?? "").trim().toUpperCase();
    const symbol = String(holding?.symbol ?? "").trim().toUpperCase();
    const weight = Number(holding?.weight);
    if (!cusip || priorCusip.has(cusip)) continue;
    if (!symbol || priorSymbol.has(symbol) || seen.has(symbol)) continue;
    if (!universe.has(symbol)) continue;
    if (!Number.isFinite(weight)) continue;
    seen.add(symbol);
    out.push({ symbol, manager, filed, period, weight });
  }
  return out;
}

export function snapshotHoldings(holdings) {
  const cusips = [];
  const symbols = [];
  const seenC = new Set();
  const seenS = new Set();
  for (const holding of holdings ?? []) {
    const cusip = String(holding?.cusip ?? "").trim().toUpperCase();
    const symbol = String(holding?.symbol ?? "").trim().toUpperCase();
    if (cusip && !seenC.has(cusip)) {
      seenC.add(cusip);
      cusips.push(cusip);
    }
    if (symbol && !seenS.has(symbol)) {
      seenS.add(symbol);
      symbols.push(symbol);
    }
  }
  cusips.sort();
  symbols.sort();
  return { cusips, symbols };
}

function publishedFresh(published, today) {
  if (!published || !Array.isArray(published.rows)) return false;
  return filingAsOfFresh(published.diffAsOf, today);
}

/**
 * Decide which first-time rows to publish, and the snapshot to store.
 * A manager whose fetch failed keeps its baseline and publishes nothing.
 * The first stored snapshot does not call every holding new; a fetched
 * previous filing is a real prior and may publish a diff.
 * @param {object | null} stored
 * @param {Record<string, object | null>} fetched keyed by manager id
 * @param {string} today
 * @param {Set<string>} universe
 */
export function decide13fPublish(stored, fetched, today, universe) {
  const day = ymd(today);
  const prevManagers =
    stored?.managers && typeof stored.managers === "object" ? stored.managers : {};
  const nextManagers = {};
  /** @type {Array<{ symbol: string, manager: string, filed: string, period: string }>} */
  const rows = [];
  for (const id of Object.keys(fetched)) {
    const prev = prevManagers[id] ?? null;
    const cur = fetched[id];
    if (!cur || !cur.accession || !Array.isArray(cur.holdings)) {
      if (prev) nextManagers[id] = { ...prev, published: null };
      continue;
    }
    const snap = {
      accession: String(cur.accession),
      filed: ymd(cur.filed),
      period: ymd(cur.period),
      ...snapshotHoldings(cur.holdings),
    };
    if (!snap.filed || !snap.period) {
      if (prev) nextManagers[id] = { ...prev, published: null };
      continue;
    }
    const manager = String(cur.manager ?? "").toUpperCase();
    if (!prev) {
      const prior = cur.prior ?? null;
      const found = prior
        ? firstTimesBetween(snapshotHoldings(prior.holdings), cur.holdings, {
            manager,
            filed: snap.filed,
            period: snap.period,
          }, universe)
        : [];
      const published =
        found.length > 0 ? { diffAsOf: day, rows: found } : null;
      nextManagers[id] = { ...snap, published };
      if (published && day) rows.push(...found);
      continue;
    }
    if (prev.accession === snap.accession) {
      const keep = publishedFresh(prev.published, day) ? prev.published : null;
      nextManagers[id] = { ...snap, published: keep };
      if (keep) rows.push(...keep.rows);
      continue;
    }
    const found = firstTimesBetween(
      { cusips: prev.cusips ?? [], symbols: prev.symbols ?? [] },
      cur.holdings,
      { manager, filed: snap.filed, period: snap.period },
      universe,
    );
    const published = found.length > 0 ? { diffAsOf: day, rows: found } : null;
    nextManagers[id] = { ...snap, published };
    if (published && day) rows.push(...found);
  }
  return {
    stored: { managers: nextManagers },
    rows: rows.map((row) => ({
      symbol: row.symbol,
      manager: row.manager,
      filed: row.filed,
      period: row.period,
    })),
  };
}

const FILING_KEYS = [
  "form4FileDate",
  "form4BuyerCount",
  "form4PurchaseCount",
  "new13f",
  "f",
  "b",
  "q",
  "h",
];

function stripFilingKeys(row) {
  for (const key of FILING_KEYS) delete row[key];
}

function rowHasTape(row) {
  return (
    row.rsi != null ||
    row.drawdownFromHigh != null ||
    row.momentum != null ||
    row.lastClose != null ||
    row.r != null ||
    row.d != null ||
    row.m != null ||
    row.c != null ||
    row.rangePosition != null ||
    row.volumeVsMedian != null ||
    row.tightRange != null
  );
}

/**
 * Strip previous filing keys, then set this run's passes and rebuild `signalScore`
 * from the bar facts plus those passes. A null feed means that feed failed:
 * its keys stay off. An empty array means the feed ran and nothing passed.
 * @param {Record<string, object>} items
 * @param {{ insiders: object[] | null, asOf: string, universe: Set<string> }} facts
 */
export function applyFilingFacts(items, facts) {
  const asOf = ymd(facts.asOf) ? facts.asOf : null;
  /** @type {Map<string, object>} */
  const insiders = new Map();
  if (Array.isArray(facts.insiders) && asOf) {
    for (const row of facts.insiders) {
      const passed = passInsider({ ...row, inUniverse: true }, { asOf });
      if (!passed) continue;
      if (!facts.universe.has(passed.symbol)) continue;
      insiders.set(passed.symbol, passed);
    }
  }
  const symbols = new Set([...Object.keys(items), ...insiders.keys()]);
  for (const symbol of symbols) {
    const row = items[symbol] && typeof items[symbol] === "object"
      ? { ...items[symbol] }
      : {};
    stripFilingKeys(row);
    let extra = 0;
    const insider = insiders.get(symbol);
    if (insider) {
      row.form4FileDate = insider.lastFileDate;
      row.form4BuyerCount = insider.buyerCount;
      row.form4PurchaseCount = insider.purchaseCount;
      extra += insider.contribution;
    }
    const score = rebuildSignalScore(row, extra);
    if (score == null) delete row.signalScore;
    else row.signalScore = score;
    if (!rowHasTape(row) && !row.form4FileDate) {
      delete items[symbol];
      continue;
    }
    items[symbol] = row;
  }
  return items;
}
