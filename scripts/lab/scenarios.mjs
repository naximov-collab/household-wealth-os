/**
 * Scanner lab scenarios: each is a candidate way of picking about 10 shares,
 * written down with its reasoning before it is tested live. The lab
 * (scripts/scanner-lab.mjs) backtests every scenario on the same history,
 * logs each one's list every night in a frozen record, and scores those
 * lists later on prices nobody had seen when the list was made.
 *
 * Adding a scenario: append an object to SCENARIOS with a new `id`, version
 * 1, a plain-English `hypothesis` and `rules`, and a `decide` function. Never
 * change what an existing version does: give it `version + 1` instead, so
 * the live record starts a new chapter rather than blending old and new
 * rules. See docs/SCANNER_LAB.md.
 *
 * `decide(ctx)` returns the scenario's holdings after today's close (traded at
 * the next close). `ctx` gives:
 * - `members`: yesterday's holdings (symbols);
 * - `ranked`: today's momentum ranking (engine rankPool rows: symbol, market,
 *   mom, pct, rank), best first, tradable and large-at-the-time shares only;
 * - `feature(symbol)`: { vol, offHigh, r1, r3, freshUp } for a ranked share
 *   (annualised volatility over a quarter, share below its 52-week high,
 *   1- and 3-month total returns, fresh bullish chart signals);
 * - `newQuarter`: true on the first session of a calendar quarter;
 * - `day`: the session date; `random(seed)`: a repeatable random number.
 */

/** List size every scenario aims for. */
export const LIST_SIZE = 10;

/** The classic bullish signals the "chart-confirmed" scenario counts. */
export const CLASSIC_BULLISH = [
  "rsi-div-up",
  "macd-div-up",
  "obv-div-up",
  "hidden-div-up",
  "macd-cross-up",
  "golden-cross",
  "ma20-50-up",
  "high-52w-volume",
  "range-break-up",
  "double-bottom",
  "inverse-head-shoulders",
  "triangle-up",
  "flag-up",
  "engulfing-up",
  "hammer",
  "stochastic-up",
];

/**
 * A buffered list: keep members still within `keepWithin` of the momentum
 * ranking, then fill free places from `order` (best first), taking only
 * names inside `joinWithin` of that order.
 * @param {string[]} members
 * @param {string[]} order candidates, best first
 * @param {Map<string, number>} momRank
 * @param {{ joinWithin?: number, keepWithin?: number }} [rules]
 */
export function bufferedStep(members, order, momRank, rules = {}) {
  const joinWithin = rules.joinWithin ?? LIST_SIZE;
  const keepWithin = rules.keepWithin ?? 30;
  const kept = members.filter((s) => (momRank.get(s) ?? Infinity) <= keepWithin);
  const out = [...kept];
  for (const s of order.slice(0, joinWithin)) {
    if (out.length >= LIST_SIZE) break;
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** Z-scores of a numeric field across rows (0 when all equal). */
function zscores(values) {
  const n = values.length;
  const m = values.reduce((a, b) => a + b, 0) / (n || 1);
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - m) ** 2, 0) / (n || 1));
  return values.map((v) => (sd > 0 ? (v - m) / sd : 0));
}

/** The top `k` of today's momentum ranking with features (some may lack them). */
function topWithFeatures(ctx, k) {
  return ctx.ranked
    .slice(0, k)
    .map((r) => ({ ...r, f: ctx.feature(r.symbol) }))
    .filter((r) => r.f != null);
}

/**
 * Filtered scenarios pick only from the top 20 by momentum and keep a share
 * while it stays in the top 30: the gap stops a share on the edge from
 * leaving and rejoining day after day.
 */
const JOIN_FROM = 20;

const momRankOf = (ctx) => new Map(ctx.ranked.map((r) => [r.symbol, r.rank]));

/**
 * The momentum list with one exit rule: a member that triggers it is sold, and
 * no share that triggered it in the last 10 sessions may join.
 */
function momentumWithExit(kind) {
  return (ctx) => {
    const members = ctx.members.filter((s) => !ctx.exitHit(s, kind));
    const order = ctx.ranked
      .slice(0, 30)
      .map((r) => r.symbol)
      .filter((s) => !ctx.exitHit(s, kind));
    return bufferedStep(members, order, momRankOf(ctx));
  };
}

const EXIT_NOTE =
  "Added 30 Nov 2026 from the exit study: in the backtest every exit rule lowered the momentum list's return; the live record checks that going forward.";

export const SCENARIOS = [
  {
    id: "mom10",
    version: 1,
    name: "Momentum top 10 (the scanner)",
    added: "2026-11-30",
    hypothesis:
      "Shares that rose most over the last year (leaving out the latest month) keep beating the average for a while. The best-documented price effect, and the only one that passed this project's tests.",
    rules: "Rank on 12-1 month momentum within each market, pooled. Join at rank 10 or better; leave only below rank 30. Checked every session.",
    decide: (ctx) => bufferedStep(ctx.members, ctx.ranked.map((r) => r.symbol), momRankOf(ctx)),
  },
  {
    id: "mom10-quarterly",
    version: 1,
    name: "Momentum top 10, swapped once a quarter",
    added: "2026-11-30",
    hypothesis: "The same edge with fewer trades: if the effect is slow, checking daily only adds cost.",
    rules: "On the first session of each calendar quarter, hold exactly the top 10 by momentum; no changes in between.",
    decide: (ctx) => (ctx.newQuarter || ctx.members.length === 0 ? ctx.ranked.slice(0, LIST_SIZE).map((r) => r.symbol) : ctx.members),
  },
  {
    id: "big-winner",
    version: 1,
    name: "Big-winner score",
    added: "2026-11-30",
    hypothesis:
      "Among momentum leaders, the few huge winners come most often from the strongest, most volatile ones that have dipped a little off their high (found in the 2017–2026 data, so the live record is its first clean test).",
    rules:
      "Take the top 20 by momentum. Score each by the sum of z-scores of momentum, volatility and distance below the 52-week high. Join from the top 10 by score; leave below momentum rank 30.",
    decide: (ctx) => {
      const rows = topWithFeatures(ctx, JOIN_FROM);
      const zm = zscores(rows.map((r) => r.mom));
      const zv = zscores(rows.map((r) => r.f.vol));
      const zd = zscores(rows.map((r) => r.f.offHigh));
      const order = rows
        .map((r, i) => ({ s: r.symbol, score: zm[i] + zv[i] + zd[i] }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.s);
      return bufferedStep(ctx.members, order, momRankOf(ctx));
    },
  },
  {
    id: "dip-leaders",
    version: 1,
    name: "Leaders on a dip",
    added: "2026-11-30",
    hypothesis: "Buying a momentum leader after a pullback beats buying it at its high: the trend is intact, the entry is cheaper.",
    rules: "Top 20 by momentum that are at least 10% below their 52-week high, best momentum first. Leave below momentum rank 30.",
    decide: (ctx) => {
      const order = topWithFeatures(ctx, JOIN_FROM)
        .filter((r) => r.f.offHigh >= 0.1)
        .map((r) => r.symbol);
      return bufferedStep(ctx.members, order, momRankOf(ctx), { joinWithin: JOIN_FROM });
    },
  },
  {
    id: "hot-momentum",
    version: 1,
    name: "Volatile momentum",
    added: "2026-11-30",
    hypothesis: "The most volatile leaders carry the fattest right tail: more big winners, and more big losers.",
    rules: "Top 20 by momentum, the 10 most volatile first. Leave below momentum rank 30.",
    decide: (ctx) => {
      const order = topWithFeatures(ctx, JOIN_FROM)
        .sort((a, b) => b.f.vol - a.f.vol)
        .map((r) => r.symbol);
      return bufferedStep(ctx.members, order, momRankOf(ctx));
    },
  },
  {
    id: "calm-momentum",
    version: 1,
    name: "Calm momentum",
    added: "2026-11-30",
    hypothesis: "A control for 'volatile momentum': the steadiest leaders should give smaller swings and, if the tail matters, smaller gains.",
    rules: "Top 20 by momentum, the 10 least volatile first. Leave below momentum rank 30.",
    decide: (ctx) => {
      const order = topWithFeatures(ctx, JOIN_FROM)
        .sort((a, b) => a.f.vol - b.f.vol)
        .map((r) => r.symbol);
      return bufferedStep(ctx.members, order, momRankOf(ctx));
    },
  },
  {
    id: "chart-confirmed",
    version: 1,
    name: "Momentum plus a classic chart signal",
    added: "2026-11-30",
    hypothesis:
      "Alex's way of working: a strong trend confirmed by a classic bullish signal (divergence, cross, breakout, reversal candle) is a better entry than the trend alone.",
    rules: `Top 20 by momentum with a bullish signal in the last 3 sessions (${CLASSIC_BULLISH.length} classic signals), best momentum first. Leave below momentum rank 30.`,
    decide: (ctx) => {
      const order = topWithFeatures(ctx, JOIN_FROM)
        .filter((r) => r.f.freshUp.some((id) => CLASSIC_BULLISH.includes(id)))
        .map((r) => r.symbol);
      return bufferedStep(ctx.members, order, momRankOf(ctx), { joinWithin: JOIN_FROM });
    },
  },
  {
    id: "exit-divergence",
    version: 1,
    name: "Momentum, sell on a bearish RSI divergence",
    added: "2026-11-30",
    hypothesis: `A bearish RSI divergence (price higher, RSI lower) warns that a run is tiring: selling then should keep more of the gain. ${EXIT_NOTE}`,
    rules: "The momentum top 10, but a share with a bearish daily RSI divergence is sold and cannot rejoin for 10 sessions.",
    decide: momentumWithExit("divergence"),
  },
  {
    id: "exit-blowoff",
    version: 1,
    name: "Momentum, sell on a blow-off",
    added: "2026-11-30",
    hypothesis: `A blow-off (RSI 80+ with the price 3 ATR above its 50-day average) is the classic peak: selling into it should beat holding through the fall. ${EXIT_NOTE}`,
    rules: "The momentum top 10, but a share in a blow-off is sold and cannot rejoin for 10 sessions.",
    decide: momentumWithExit("blowOff"),
  },
  {
    id: "exit-200day",
    version: 1,
    name: "Momentum, sell under the 200-day average",
    added: "2026-11-30",
    hypothesis: `A close under the 200-day average says the long trend has turned: getting out then should avoid the worst falls. ${EXIT_NOTE}`,
    rules: "The momentum top 10, but a share closing under its 200-day average is sold and cannot rejoin until it has been back above for 10 sessions.",
    decide: momentumWithExit("below200"),
  },
  {
    id: "exit-trail25",
    version: 1,
    name: "Momentum, 25% trailing stop",
    added: "2026-11-30",
    hypothesis: `Cap the damage: sell any share 25% below its six-month high, and let the rest run. ${EXIT_NOTE}`,
    rules: "The momentum top 10, but a share 25% or more under its highest close of the last six months is sold and waits 10 sessions to rejoin.",
    decide: momentumWithExit("trail25"),
  },
  {
    id: "exit-low55",
    version: 1,
    name: "Momentum, sell under the 55-day low",
    added: "2026-11-30",
    hypothesis: `The trend-follower's exit: a close under the lowest close of the last 55 sessions marks a broken trend. ${EXIT_NOTE}`,
    rules: "The momentum top 10, but a share closing under its 55-day low is sold and cannot rejoin for 10 sessions.",
    decide: momentumWithExit("low55"),
  },
  {
    id: "placebo",
    version: 1,
    name: "Random 10 (placebo)",
    added: "2026-11-30",
    hypothesis:
      "A control: 10 tradable large shares picked at random each quarter. Any scenario that cannot beat this has no skill, however good it looks.",
    rules: "On the first session of each quarter, 10 shares drawn at random (repeatably, from the date) from everything ranked that day.",
    decide: (ctx) => {
      if (!ctx.newQuarter && ctx.members.length > 0) return ctx.members;
      const pool = ctx.ranked.map((r) => r.symbol);
      const out = [];
      for (let k = 0; out.length < Math.min(LIST_SIZE, pool.length) && k < pool.length * 4; k++) {
        const s = pool[Math.floor(ctx.random(`${ctx.day}:${k}`) * pool.length)];
        if (!out.includes(s)) out.push(s);
      }
      return out;
    },
  },
];

/** A scenario's chapter key: id and version. */
export function chapterOf(s) {
  return `${s.id}@v${s.version}`;
}
