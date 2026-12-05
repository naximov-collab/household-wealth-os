/**
 * Pure measurement for the Scout retirement brief.
 * No network. The desktop script fetches; this file turns bars,
 * dividends, and SEC annuals into a classify input and a short D1 payload.
 */

import { candleDay } from "./scout-scores-util.mjs";

export const D1_SQL_MAX_BYTES = 100_000;
export const BRIEF_HORIZON = 252;
const REBUY_WINDOW = 63;

const ROLE_WIRE = { build: "b", rich: "r", broken: "x", none: "n" };
const BAND_WIRE = { cheap: "c", typical: "t", rich: "r" };

/**
 * @param {string[]} argv
 */
/**
 * HL statements use legal names ("Adobe Inc"). The universe seed often does not.
 * Pull the household name â†’ Yahoo ticker pairs out of the shared map.
 * @param {string} source
 */
export function tickerByStockFromSource(source) {
  /** @type {Map<string, string>} */
  const map = new Map();
  const re = /^\s*(?:"([^"]+)"|([A-Za-z]\w*))\s*:\s*\{\s*ticker:\s*"([^"]+)"/gm;
  for (const match of source.matchAll(re)) {
    const name = match[1] || match[2];
    const ticker = String(match[3] || "").trim().toUpperCase();
    if (name && ticker) map.set(name, ticker);
  }
  return map;
}

/**
 * @param {{ stock?: string, key?: string, tickerByKey?: Map<string, string>, tickerByStock?: Map<string, string>, byName?: Map<string, string> }} row
 */
export function resolveBookSymbol(row) {
  const stock = String(row.stock ?? "");
  if (/spacex/i.test(stock)) return "";
  const override = String(row.tickerByKey?.get(row.key ?? "") ?? "").trim().toUpperCase();
  const mapped = String(row.tickerByStock?.get(stock) ?? "").trim().toUpperCase();
  const seeded = String(row.byName?.get(stock.trim().toLowerCase()) ?? "").trim().toUpperCase();
  const ticker = override || mapped || seeded;
  if (!ticker || ticker === "SPCX") return "";
  return ticker;
}

export function parseBriefArgs(argv) {
  const out = {
    selfCheck: false,
    silent: false,
    plain: false,
    skipPublish: false,
    local: false,
    limit: 0,
    all: false,
  };
  for (const a of argv) {
    if (a === "--self-check") out.selfCheck = true;
    else if (a === "--silent") out.silent = true;
    else if (a === "--plain") out.plain = true;
    else if (a === "--skip-publish") out.skipPublish = true;
    else if (a === "--local") out.local = true;
    else if (a === "--all") out.all = true;
    else if (a.startsWith("--limit=")) {
      const n = Number(a.slice("--limit=".length));
      if (Number.isFinite(n) && n > 0) out.limit = Math.floor(n);
    }
  }
  return out;
}

/**
 * Yahoo quotes London shares in pence (GBp). The brief speaks in pounds.
 * Ratios (yield, trend) are unchanged because dividends scale with price.
 * @param {Record<string, unknown> | null | undefined} result
 * @param {{ bars: unknown[], dividends: { date: string, amount: number }[] }} chart
 */
export function scaleChartToMajor(result, chart) {
  const ccy = String(result?.meta?.currency ?? "");
  if (ccy !== "GBp" && ccy !== "GBX") return chart;
  const scale = 0.01;
  return {
    bars: chart.bars.map((bar) => [
      bar[0],
      scalePrice(bar[1]),
      scalePrice(bar[2]),
      scalePrice(bar[3]),
      scalePrice(bar[4]),
      bar[5],
    ]),
    dividends: chart.dividends.map((d) => ({ date: d.date, amount: d.amount * scale })),
  };
}

function scalePrice(value) {
  return typeof value === "number" && Number.isFinite(value) ? value * 0.01 : value;
}

export function dividendsFromYahooResult(result) {
  const events = result?.events?.dividends;
  if (!events || typeof events !== "object") return [];
  const offset = Number(result?.meta?.gmtoffset) || 0;
  /** @type {{ date: string, amount: number }[]} */
  const out = [];
  for (const [key, entry] of Object.entries(events)) {
    const amount = Number(entry?.amount);
    if (!(amount > 0)) continue;
    const raw = entry?.date ?? Number(key);
    let date = "";
    if (typeof raw === "number" && Number.isFinite(raw)) date = candleDay(raw, offset);
    else date = String(raw ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({ date, amount });
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/**
 * @param {string} iso
 * @param {number} days
 */
export function addIsoDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Dividends in (start, end], date strings inclusive on the end.
 * @param {{ date: string, amount: number }[]} divs
 */
function sumDividends(divs, startExclusive, endInclusive) {
  let sum = 0;
  for (const d of divs) {
    if (d.date > startExclusive && d.date <= endInclusive) sum += d.amount;
  }
  return sum;
}

function trailingYieldOn(divs, day, price) {
  if (!(price > 0) || !day) return null;
  const start = addIsoDays(day, -365);
  return sumDividends(divs, start, day) / price;
}

/**
 * Completed calendar years only. A partial current year is not a cut.
 * @param {{ date: string, amount: number }[]} divs
 * @param {string | null} asOf
 */
export function completedDividendYears(divs, asOf) {
  const cutoff = asOf ? Number(asOf.slice(0, 4)) : 9999;
  /** @type {Map<number, number>} */
  const totals = new Map();
  for (const d of divs) {
    const year = Number(d.date.slice(0, 4));
    if (!Number.isFinite(year) || year >= cutoff) continue;
    totals.set(year, (totals.get(year) ?? 0) + d.amount);
  }
  return [...totals.entries()]
    .map(([year, total]) => ({ year, total }))
    .sort((a, b) => a.year - b.year);
}

/**
 * Last close of each calendar month.
 * @param {Array<[string, number, number, number, number, number]>} bars
 */
function monthEnds(bars) {
  /** @type {Map<string, { day: string, close: number }>} */
  const months = new Map();
  for (const bar of bars) {
    const day = bar[0];
    const close = bar[4];
    if (!day || !(close > 0)) continue;
    months.set(day.slice(0, 7), { day, close });
  }
  return [...months.values()];
}

function priceOnOrBefore(bars, day) {
  let px = null;
  for (const bar of bars) {
    if (bar[0] <= day) px = bar[4];
    else break;
  }
  return px != null && px > 0 ? px : null;
}

/**
 * The one unit a series is read in. Mixing units mixed currencies: a 20-F
 * filer (BABA, BIDU) reports yuan, and some years also carry a dollar line.
 * With `requireUnit`, only a matching unit is used (EPS must be in dollars to
 * compare with a dollar price; yuan per ordinary share is also the wrong share
 * for an ADS). Otherwise the unit with the most annual rows.
 * @param {Record<string, unknown>} units
 * @param {RegExp | undefined} requireUnit
 */
function pickUnit(units, requireUnit) {
  let best = null;
  let bestRows = -1;
  for (const [key, arr] of Object.entries(units)) {
    if (!Array.isArray(arr)) continue;
    if (requireUnit && !requireUnit.test(key)) continue;
    const rows = arr.filter((row) => row?.fp === "FY").length;
    if (rows > bestRows) {
      best = arr;
      bestRows = rows;
    }
  }
  return best;
}

/**
 * One FY row per concept, latest filing wins. Quarters are dropped.
 * @param {Record<string, unknown>} usGaap
 * @param {string[]} names
 * @param {{ requireUnit?: RegExp }} [opts]
 */
export function annualSeries(usGaap, names, opts = {}) {
  for (const name of names) {
    const node = usGaap?.[name];
    const units = node?.units;
    if (!units || typeof units !== "object") continue;
    /**
     * Keyed by the period's end date. SEC's `fy` is the fiscal year of the
     * filing, and each 10-K repeats two prior years under the same `fy`, so
     * keying by `fy` could mix periods. Every filed version is kept, so a
     * backtest can use only what had been filed by a date.
     * @type {Map<string, { end: string, versions: Array<{ filed: string, val: number }> }>}
     */
    const byEnd = new Map();
    const chosen = pickUnit(units, opts.requireUnit);
    for (const row of chosen ?? []) {
      if (row?.fp !== "FY") continue;
      const form = String(row.form ?? "");
      if (form && !/^(10-K|20-F|40-F)/.test(form)) continue;
      const val = Number(row.val);
      const end = String(row.end ?? "").slice(0, 10);
      if (!Number.isFinite(val) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) continue;
      const start = String(row.start ?? "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(start)) {
        // A full year only: 10-Ks also carry quarters and odd stub periods.
        const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
        if (days < 300 || days > 380) continue;
      }
      const filed = String(row.filed ?? "").slice(0, 10);
      const entry = byEnd.get(end) ?? { end, versions: [] };
      if (!entry.versions.some((v) => v.filed === filed && v.val === val)) {
        entry.versions.push({ filed, val });
      }
      byEnd.set(end, entry);
    }
    if (byEnd.size > 0) {
      return [...byEnd.values()]
        .map((entry) => {
          const versions = entry.versions.sort((a, b) => a.filed.localeCompare(b.filed));
          const latest = versions[versions.length - 1];
          return {
            // The calendar year the period ends in; consecutive years differ by one.
            fy: Number(entry.end.slice(0, 4)),
            end: entry.end,
            val: latest.val,
            filed: latest.filed,
            versions,
          };
        })
        .sort((a, b) => a.end.localeCompare(b.end));
    }
  }
  return [];
}

/**
 * @param {unknown} factsJson SEC companyfacts JSON
 */
export function annualsFromCompanyFacts(factsJson) {
  const gaap =
    factsJson && typeof factsJson === "object"
      ? /** @type {Record<string, unknown>} */ (factsJson).facts?.["us-gaap"] ?? {}
      : {};
  return {
    revenue: annualSeries(gaap, [
      "RevenueFromContractWithCustomerExcludingAssessedTax",
      "Revenues",
      "SalesRevenueNet",
    ]),
    // Dollars per share only: the price it is compared with is in dollars.
    eps: annualSeries(gaap, ["EarningsPerShareDiluted", "EarningsPerShareBasic"], {
      requireUnit: /^USD\/shares$/,
    }),
    cfo: annualSeries(gaap, ["NetCashProvidedByUsedInOperatingActivities"]),
    capex: annualSeries(gaap, [
      "PaymentsToAcquirePropertyPlantAndEquipment",
      "PaymentsToAcquireProductiveAssets",
    ]),
    shares: annualSeries(gaap, [
      "WeightedAverageNumberOfDilutedSharesOutstanding",
      "WeightedAverageNumberOfSharesOutstandingBasic",
    ]),
    dividendsPaid: annualSeries(gaap, [
      "PaymentsOfDividends",
      "PaymentsOfDividendsCommonStock",
    ]),
  };
}

function yoy(series) {
  /** @type {number[]} */
  const out = [];
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1];
    const cur = series[i];
    if (cur.fy !== prev.fy + 1) continue;
    if (!(Math.abs(prev.val) > 0)) continue;
    out.push((cur.val - prev.val) / Math.abs(prev.val));
  }
  return out;
}

function alignFcf(cfo, capex) {
  const cap = new Map(capex.map((row) => [row.fy, row]));
  /** @type {{ fy: number, end: string, val: number }[]} */
  const out = [];
  for (const row of cfo) {
    const spend = cap.get(row.fy);
    if (!spend) continue;
    out.push({ fy: row.fy, end: row.end, val: row.val - Math.abs(spend.val) });
  }
  return out;
}

function latestPayout(fcf, shares, dividendsPaid, dividendYears) {
  const usable = fcf.filter((row) => row.val > 0);
  if (usable.length === 0) return null;
  const last = usable[usable.length - 1];
  const cash = dividendsPaid.find((row) => row.fy === last.fy);
  if (cash && Math.abs(cash.val) > 0) {
    const ratio = Math.abs(cash.val) / last.val;
    return ratio > 0 && ratio <= 5 ? ratio : null;
  }
  const share = [...shares].reverse().find((row) => row.fy <= last.fy && row.val > 0);
  const divYear = dividendYears.find((row) => row.year === last.fy);
  if (share && divYear && divYear.total > 0) {
    const ratio = (divYear.total * share.val) / last.val;
    return ratio > 0 && ratio <= 5 ? ratio : null;
  }
  return null;
}

/** Rows saved before versions were kept: assume a 10-K is out 90 days after year end. */
const FILING_LAG_DAYS = 90;

function plusDays(day, n) {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t + n * 86_400_000).toISOString().slice(0, 10) : day;
}

/**
 * Only what had been filed by `asOf`, at the value filed then: the original
 * figure, or a restatement once that was filed. Without `asOf`, every row at
 * its latest value (the live brief).
 */
export function annualsAsOf(annuals, asOf) {
  const keep = (rows) =>
    (rows ?? []).flatMap((row) => {
      if (!asOf) return [row];
      if (Array.isArray(row.versions) && row.versions.length > 0) {
        const known = row.versions.filter((v) => v.filed && v.filed <= asOf);
        if (known.length === 0) return [];
        return [{ ...row, val: known[known.length - 1].val }];
      }
      return plusDays(row.end, FILING_LAG_DAYS) <= asOf ? [row] : [];
    });
  return {
    revenue: keep(annuals?.revenue),
    eps: keep(annuals?.eps),
    cfo: keep(annuals?.cfo),
    capex: keep(annuals?.capex),
    shares: keep(annuals?.shares),
    dividendsPaid: keep(annuals?.dividendsPaid),
  };
}

/**
 * Point-in-time inputs for classifySymbol. `asOf` drops later bars and filings.
 * @param {{
 *   bars: Array<[string, number, number, number, number, number]>,
 *   dividends?: { date: string, amount: number }[],
 *   annuals?: ReturnType<typeof annualsFromCompanyFacts> | null,
 *   asOf?: string | null,
 * }} args
 */
export function buildMeasure(args) {
  const asOf = args.asOf ?? null;
  const bars = (args.bars ?? []).filter((bar) => !asOf || bar[0] <= asOf);
  const dividends = (args.dividends ?? []).filter((d) => !asOf || d.date <= asOf);
  const lastBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const day = lastBar ? lastBar[0] : asOf;
  const months = monthEnds(bars);
  const lastMonth = months.length > 0 ? months[months.length - 1] : null;
  const price = lastMonth?.close ?? (lastBar ? lastBar[4] : null);
  const asOfDay = lastMonth?.day ?? day;
  /** @type {number[]} */
  const yieldHistory = [];
  for (const month of months.slice(0, -1)) {
    const y = trailingYieldOn(dividends, month.day, month.close);
    if (y != null && Number.isFinite(y)) yieldHistory.push(y);
  }
  const trailingYield =
    asOfDay && price != null ? trailingYieldOn(dividends, asOfDay, price) : null;
  const dividendYears = completedDividendYears(dividends, asOfDay);
  const annuals = annualsAsOf(args.annuals, asOfDay);
  const fcf = alignFcf(annuals.cfo, annuals.capex);
  const multiples = [];
  for (const row of annuals.eps) {
    if (!(row.val > 0)) continue;
    const px = priceOnOrBefore(bars, row.end);
    if (!(px > 0)) continue;
    multiples.push({ end: row.end, eps: row.val, multiple: px / row.val });
  }
  let valuationMultiple = null;
  /** @type {number[]} */
  let valuationHistory = [];
  if (multiples.length > 0 && price != null && price > 0 && asOfDay) {
    const latest = multiples[multiples.length - 1];
    const ageStart = addIsoDays(latest.end, 730);
    if (asOfDay <= ageStart) {
      valuationMultiple = price / latest.eps;
      valuationHistory = multiples.slice(0, -1).map((row) => row.multiple);
    }
  }
  return {
    dividendYears,
    trailingYield,
    yieldHistory,
    payoutRatio: latestPayout(fcf, annuals.shares, annuals.dividendsPaid, dividendYears),
    valuationMultiple,
    valuationHistory,
    growthYoY: yoy(annuals.revenue),
    fcfYoY: yoy(fcf),
    price: price != null && price > 0 ? price : null,
    closes: bars.map((bar) => bar[4]).filter((n) => n > 0),
  };
}

/**
 * Rich names: within 63 sessions the later low clears a 2.5% round trip
 * on at least half of 30 fires. Otherwise a rich holding stays a hold.
 * @param {number[]} gaps (price âˆ’ later low) / price
 */
/**
 * Replays the brief's "rich: sell, rebuy cheaper" on one reading, as you would
 * do it: sell at the next session's open, buy back once the price reaches the
 * rebuy price (at the open if it gaps below), or at the close after
 * REBUY_WINDOW sessions if it never does. Returns the gain in shares after the
 * round trip and any dividends missed while out, or null when the label would
 * have said hold (the gap does not clear costs) or the data ends first.
 * @param {Array<[string, number, number | null, number | null, number, number | null]>} bars
 * @param {Array<{ date: string, amount: number }>} dividends
 * @param {number} i the bar the reading was made on
 * @param {number | null} cheapPrice the brief's rebuy price
 * @param {number} cost HL round trip as a fraction
 */
export function rebuyTrade(bars, dividends, i, cheapPrice, cost) {
  const now = bars[i]?.[4];
  const sellAt = i + 1;
  if (!(cheapPrice != null && cheapPrice > 0) || !(now > 0) || sellAt >= bars.length) return null;
  if ((now - cheapPrice) / now <= cost) return null;
  const sell = bars[sellAt][1] > 0 ? bars[sellAt][1] : bars[sellAt][4];
  if (!(sell > 0)) return null;
  let back = null;
  let backAt = -1;
  const last = sellAt + REBUY_WINDOW;
  for (let k = sellAt; k <= Math.min(last, bars.length - 1); k++) {
    const open = bars[k][1];
    const low = bars[k][3];
    if (k > sellAt && open > 0 && open <= cheapPrice) {
      back = open;
      backAt = k;
      break;
    }
    if (low != null && low > 0 && low <= cheapPrice) {
      back = Math.min(cheapPrice, sell);
      backAt = k;
      break;
    }
  }
  if (back == null) {
    if (last >= bars.length) return null;
    back = bars[last][4];
    backAt = last;
  }
  if (!(back > 0)) return null;
  let missed = 0;
  for (const d of dividends ?? []) {
    if (d.date > bars[sellAt][0] && d.date <= bars[backAt][0] && Number.isFinite(d.amount)) missed += d.amount;
  }
  return sell / back - 1 - cost - missed / sell;
}

function roundTo(value, dp) {
  if (value == null || !Number.isFinite(value)) return null;
  const f = 10 ** dp;
  return Math.round(value * f) / f;
}

function compactRow(row) {
  const symbol = String(row?.symbol ?? "").trim().toUpperCase();
  if (!symbol) return null;
  const role = ROLE_WIRE[row.role] ?? "n";
  /** @type {Record<string, unknown>} */
  const out = { s: symbol, role };
  if (row.sleeve === "income") out.sl = "i";
  else if (row.sleeve === "growth") out.sl = "g";
  const y = roundTo(row.yield, 4);
  if (y != null) out.y = y;
  if (row.years != null && Number.isFinite(row.years)) out.yrs = Math.round(row.years);
  const cov = roundTo(row.payout, 2);
  if (cov != null) out.cov = cov;
  if (row.band && BAND_WIRE[row.band]) out.band = BAND_WIRE[row.band];
  const px = roundTo(row.price, 4);
  if (px != null) out.px = px;
  const cheap = roundTo(row.cheapPrice, 4);
  if (cheap != null) out.cheap = cheap;
  const vol = roundTo(row.vol, 3);
  if (vol != null) out.vol = vol;
  if (row.trendUp === true) out.trend = 1;
  else if (row.trendUp === false) out.trend = 0;
  if (row.stretched) out.stretch = 1;
  if (row.nearHigh) out.high = 1;
  if (typeof row.why === "string" && row.why) out.why = row.why;
  return out;
}

function clipNote(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  return text.slice(0, 180);
}

/**
 * Short keys for the one D1 brief column. Study lists stay at 8.
 * Held names stay capped so the statement fits the 100 KB SQL limit.
 * @param {{
 *   asOf: string,
 *   gates: { income?: boolean, growth?: boolean, rebuy?: boolean, exit?: boolean },
 *   income?: object[],
 *   growth?: object[],
 *   held?: object[],
 *   incomeNote?: string | null,
 *   growthNote?: string | null,
 * }} doc
 */
export function compactBrief(doc) {
  const gates = doc.gates ?? {};
  /** @type {Record<string, unknown>} */
  const out = {
    asOf: doc.asOf,
    gates: {
      i: gates.income === true,
      g: gates.growth === true,
      r: gates.rebuy === true,
      x: gates.exit === true,
    },
    income: (doc.income ?? []).slice(0, 8).map(compactRow).filter(Boolean),
    growth: (doc.growth ?? []).slice(0, 8).map(compactRow).filter(Boolean),
    held: (doc.held ?? []).slice(0, 80).map(compactRow).filter(Boolean),
  };
  const incomeNote = clipNote(doc.incomeNote);
  const growthNote = clipNote(doc.growthNote);
  if (incomeNote) out.incomeNote = incomeNote;
  if (growthNote) out.growthNote = growthNote;
  return out;
}

/**
 * Update the brief column only. Never rewrites the tape payload.
 * Returns null when the statement would exceed the D1 cap.
 * @param {unknown} payload
 */
export function sqlUpdateBrief(payload) {
  const json = JSON.stringify(payload);
  const escaped = json.replaceAll("'", "''");
  const sql =
    "UPDATE scout_tape_scores SET brief = '" +
    escaped +
    "' WHERE id = 1;\n";
  if (Buffer.byteLength(sql) > D1_SQL_MAX_BYTES) return null;
  return sql;
}
