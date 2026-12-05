/**
 * Shared statistics for the Scout backtests (retirement brief gates and the
 * weekly-verdict evidence). Pure, no network.
 *
 * What a label has to show before it is published:
 * - Returns are total returns (dividends in), net of an HL round trip, and
 *   measured against an index fund of the same market over the same dates.
 * - Samples are grouped by start year. A thousand names on the same dates move
 *   together, so a year is one observation, not a thousand: the t-statistic is
 *   taken across the yearly means.
 * - The later half of the years is a holdout: it must agree with the earlier half.
 * - Today's universe leaves out names that failed or were delisted
 *   (survivorship), which flatters every label; the gates file says so.
 */

/** Index fund per market, priced with dividends like the names themselves. */
export function benchmarkFor(symbol) {
  const s = String(symbol).toUpperCase();
  if (s.endsWith(".L")) return "ISF.L"; // iShares Core FTSE 100
  if (/\.[A-Z]{1,3}$/.test(s)) return "EXSA.DE"; // iShares STOXX Europe 600
  return "SPY"; // S&P 500
}

/**
 * Buying and later selling at HL, as a fraction: US/EU shares pay the FX
 * charge both ways plus spread (~1.5%); UK shares pay 0.5% stamp duty plus
 * spread (~1%).
 */
export function roundTripCost(symbol) {
  return String(symbol).toUpperCase().endsWith(".L") ? 0.01 : 0.015;
}

/**
 * Total return from bar i to bar j: price change plus dividends paid after
 * day i up to and including day j.
 * @param {Array<[string, number, number, number, number, number]>} bars
 * @param {Array<{ date: string, amount: number }>} dividends
 * @param {number} i
 * @param {number} j
 */
export function totalReturn(bars, dividends, i, j) {
  const start = bars[i];
  const end = bars[j];
  if (!start || !end || !(start[4] > 0) || !(end[4] > 0)) return null;
  let paid = 0;
  for (const d of dividends ?? []) {
    // A dividend above a quarter of the price is a bad record (an amount not
    // adjusted for a later reverse split, or the wrong unit), not a payout.
    if (d.date > start[0] && d.date <= end[0] && Number.isFinite(d.amount) && d.amount <= start[4] * 0.25) paid += d.amount;
  }
  return (end[4] + paid) / start[4] - 1;
}

/** Index of the last bar on or before `day`, or -1. Bars sorted by day. */
export function barIndexOnOrBefore(bars, day) {
  let lo = 0;
  let hi = bars.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid][0] <= day) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/**
 * The index's total return between two days (null when it has no bars then).
 * @param {{ bars: any[], dividends: any[] } | null} bench
 */
export function benchmarkReturn(bench, fromDay, toDay) {
  if (!bench?.bars?.length) return null;
  const i = barIndexOnOrBefore(bench.bars, fromDay);
  const j = barIndexOnOrBefore(bench.bars, toDay);
  if (i < 0 || j <= i) return null;
  return totalReturn(bench.bars, bench.dividends, i, j);
}

function mean(xs) {
  return xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function sd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v);
}

/** A cohort counts once it has this many samples. */
const COHORT_MIN = 3;
/**
 * Each sample is capped at ±100% excess: one share that went up tenfold
 * (or a bad print) must not decide a verdict for a thousand others.
 */
const SAMPLE_CAP = 1;

/**
 * Excess-return samples, grouped by cohort (start year), tested across cohorts.
 * @param {Array<{ cohort: string, x: number }>} samples
 */
export function cohortStats(samples) {
  /** @type {Map<string, number[]>} */
  const by = new Map();
  for (const s of samples) {
    if (!Number.isFinite(s.x)) continue;
    const list = by.get(s.cohort) ?? [];
    list.push(Math.max(-SAMPLE_CAP, Math.min(SAMPLE_CAP, s.x)));
    by.set(s.cohort, list);
  }
  const cohorts = [...by.entries()]
    .filter(([, xs]) => xs.length >= COHORT_MIN)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cohort, xs]) => ({ cohort, n: xs.length, mean: mean(xs) }));
  const means = cohorts.map((c) => c.mean);
  const m = mean(means);
  const s = sd(means);
  const t = m != null && s != null && s > 0 ? m / (s / Math.sqrt(means.length)) : null;
  const half = Math.floor(cohorts.length / 2);
  const early = cohorts.slice(0, half);
  const late = cohorts.slice(half);
  return {
    n: cohorts.reduce((a, c) => a + c.n, 0),
    cohorts,
    mean: m,
    t,
    early: mean(early.map((c) => c.mean)),
    late: mean(late.map((c) => c.mean)),
  };
}

const GATE_MIN_FIRES = 30;
const GATE_MIN_COHORTS = 3;
const GATE_MIN_T = 2;

/**
 * Open only on real evidence: enough fires and years, a cross-year t of at
 * least 2 in the claimed direction, and the earlier and later halves of the
 * years agreeing.
 * @param {ReturnType<typeof cohortStats>} stats
 * @param {"above" | "below"} direction "above": beats the index; "below": trails it
 */
export function evidenceOpens(stats, direction) {
  if (stats.n < GATE_MIN_FIRES || stats.cohorts.length < GATE_MIN_COHORTS) return false;
  if (stats.t == null || stats.early == null || stats.late == null) return false;
  const sign = direction === "above" ? 1 : -1;
  return sign * stats.t >= GATE_MIN_T && sign * stats.early > 0 && sign * stats.late > 0;
}

/** A compact, publishable summary of one label's evidence. */
export function evidenceSummary(stats, direction) {
  const r = (v, dp) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** dp) / 10 ** dp);
  return {
    open: evidenceOpens(stats, direction),
    n: stats.n,
    /** Years (brief) or quarters (weekly verdicts) the samples span. */
    cohorts: stats.cohorts.length,
    from: stats.cohorts[0]?.cohort ?? null,
    mean: r(stats.mean, 4),
    t: r(stats.t, 2),
    early: r(stats.early, 4),
    late: r(stats.late, 4),
  };
}

/**
 * One side of a trade at HL as a fraction of the ticket: dealing commission
 * (£11.95 a deal), the FX charge on non-UK shares (1% each way under £25k),
 * 0.5% stamp duty on UK buys, and an estimated half-spread.
 * @param {string} symbol
 * @param {"buy" | "sell"} side
 * @param {number} [ticket] position size in pounds
 */
export function hlTradeCost(symbol, side, ticket = 5000) {
  const uk = String(symbol).toUpperCase().endsWith(".L");
  const eu = !uk && /\.[A-Z]{1,3}$/.test(String(symbol).toUpperCase());
  const commission = 11.95 / Math.max(500, ticket);
  const fx = uk ? 0 : 0.01;
  const stamp = uk && side === "buy" ? 0.005 : 0;
  const spread = uk || eu ? 0.001 : 0.0005;
  return commission + fx + stamp + spread;
}
