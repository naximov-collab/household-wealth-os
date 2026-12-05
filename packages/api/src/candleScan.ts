/**
 * Weekly-candle scan published by the desktop job.
 * The Worker expands the short column. It does not score.
 */

export type ScoutCandleKind =
  | "turned"
  | "rebound"
  | "above"
  | "bounce"
  | "quiet"
  | "stretched"
  | "broken"
  | "distribution"
  | "divergence"
  | "flag";

export type ScoutCandleRow = {
  symbol: string;
  kind: ScoutCandleKind;
  weeklyRsi: number | null;
  /** Fraction. */
  eightWeekReturn: number | null;
  /** Fraction below the three-year weekly high. */
  belowHigh3y: number | null;
  above40w: boolean | null;
  /** Desktop rank. Higher is a cleaner weekly match. Absent on older columns. */
  signalScore?: number;
  /** 1 divergence, 2 flag, 3 both. Absent when the column has no mask. */
  signalMask?: 1 | 2 | 3;
  /** Weeks of history when under 40 (a recent listing read on less history). */
  shortHistoryWeeks?: number;
};

/** What history says about one weekly verdict (26 weeks, against the index). */
export type ScoutCandleEvidence = {
  /** True only when the verdict's edge passed the test (t ≥ 2, both halves agree). */
  open: boolean;
  n: number;
  /** Mean 26-week return minus the index, as a fraction. */
  mean: number | null;
  t: number | null;
  quarters: number;
  from: string | null;
};

/** A daily RSI divergence the desktop scan found in the last five sessions. */
export type ScoutDailyDivergence = {
  symbol: string;
  side: "bullish" | "bearish";
  /** Sessions since it fired; 0 is the latest close. */
  sessionsAgo: number;
  firstRsi: number | null;
  secondRsi: number | null;
  firstPrice: number | null;
  secondPrice: number | null;
  firstDay: string | null;
  secondDay: string | null;
  /** Technical-lens rank (0 for bearish). */
  signalScore: number;
};

/** What history says about a daily divergence: the next 20 sessions. */
export type ScoutDivergenceEvidence = {
  /** True only when it beat an ordinary day (t ≥ 2, halves agree) and, if bullish, paid its costs. */
  open: boolean;
  n: number;
  /** Mean edge over an ordinary day of the same quarter, as a fraction. */
  edge: number | null;
  t: number | null;
  quarters: number;
  from: string | null;
  /** Mean return over the index before costs. */
  excess: number | null;
  /** The same after an HL round trip. */
  net: number | null;
  /** An ordinary day's return over the index. */
  anyDay: number | null;
};

/** What history says about one swing-trim rule ("70/50/60"), across the list. */
type ScoutSwingRuleEvidence = {
  /** True only when swings gained shares after costs (t ≥ 2, halves agree). */
  open: boolean;
  n: number;
  /** Mean gain per swing as a fraction of the slice, after costs. */
  mean: number | null;
  t: number | null;
  quarters: number;
  from: string | null;
  /** Share of swings that ended with more shares. */
  win: number | null;
};

/** One holding's own history under one swing rule. */
type ScoutSwingNameEvidence = { n: number; mean: number | null; win: number | null };

export type ScoutSwingEvidence = {
  rules: Record<string, ScoutSwingRuleEvidence>;
  /** Held symbol → rule key → its own swings. */
  byName: Record<string, Record<string, ScoutSwingNameEvidence>>;
};

/** One scanner-lab scenario as the Labs page shows it. */
type ScannerLabScenario = {
  id: string;
  version: number;
  name: string;
  hypothesis: string;
  rules: string;
  /** A control (placebo or the calm variant), not a candidate. */
  control: boolean;
  backtest: {
    from: string | null;
    quarters: number;
    /** Per quarter, against the average share. */
    edge: number | null;
    median: number | null;
    /** Per quarter, against the market after costs. */
    net: number | null;
    netWins: number;
    worstNet: number | null;
    holdoutEdge: number | null;
    tradesPerQuarter: number | null;
    proven: boolean;
    /** [day, ahead of the market after costs since the start]. */
    curve: Array<[string, number]>;
  } | null;
  live: {
    since: string | null;
    sessions: number;
    total: number | null;
    vsMarket: number | null;
    netVsMarket: number | null;
    wholeQuarters: number;
    verdict: string;
    holdings: string[];
    curve: Array<[string, number]>;
  } | null;
  notes: Array<{ at: string; text: string }>;
};

export type ScannerLab = { asOf: string; rule: string; scenarios: ScannerLabScenario[] };

/** One share in the market scanner's ranking. */
type ScannerRankRow = {
  symbol: string;
  /** Position in today's pooled ranking, 1 = best. */
  rank: number;
  /** 12-1 month total return. */
  mom: number | null;
  /** Last 3 months' total return. */
  r3: number | null;
  /** Annualised volatility over the last quarter. */
  vol: number | null;
  /** How far below its 52-week high, as a fraction. */
  offHigh: number | null;
  /** Conviction situation (rank band / volatility third / dip), top 30% only. */
  situation: string | null;
};

/** What past cases in one situation did over the next quarter, after a round trip. */
type ScannerConviction = {
  score: number;
  expected: number | null;
  bigWin: number | null;
  loss: number | null;
  cases: number;
  /** Share that trailed the market by 30% or more over the quarter. */
  crash: number | null;
};

/** The market scanner: today's ranking (top 30 and holdings), its backtest and conviction table. */
export type ScannerRank = {
  asOf: string;
  pool: number;
  list: {
    proven: boolean;
    /** Per quarter against the average share. */
    edge: number | null;
    median: number | null;
    quartersAhead: number | null;
    quarters: number | null;
    holdoutEdge: number | null;
    /** Per quarter against the market after costs. */
    net: number | null;
  };
  conviction: Record<string, ScannerConviction>;
  /** "Rank falls to the bottom 30%" as a sell: mean against top-half peers over a quarter. */
  rankExit: { mean: number | null; t: number | null; cases: number; proven: boolean } | null;
  rows: ScannerRankRow[];
};

export type ScoutCandleScan = {
  asOf: string;
  scanned: number;
  rows: ScoutCandleRow[];
  /** Absent until the desktop has published a backtest with the scan. */
  evidence?: Partial<Record<ScoutCandleKind, ScoutCandleEvidence>>;
  /** Daily RSI divergences: bullish for any name, bearish for holdings. */
  daily?: ScoutDailyDivergence[];
  dailyEvidence?: { bullish?: ScoutDivergenceEvidence; bearish?: ScoutDivergenceEvidence };
  /** The swing-trim backtest: per rule, and per holding. */
  swing?: ScoutSwingEvidence;
  /** Daily-candle signals (MACD, crosses, breakouts, formations, candles…): signal id → evidence. */
  dailySignals?: Record<string, ScoutDivergenceEvidence>;
  /** The scanner lab: scenarios, backtests and live records (Labs page). */
  lab?: ScannerLab;
  /** The market scanner's ranking for the Market scan card. */
  rank?: ScannerRank;
  /** Bitcoin and Ether trend rules (Crypto cards, Labs). */
  coinLab?: CoinLab;
};

const KINDS: Record<string, ScoutCandleKind> = {
  t: "turned",
  r: "rebound",
  a: "above",
  e: "bounce",
  q: "quiet",
  s: "stretched",
  b: "broken",
  d: "divergence",
  f: "flag",
  x: "distribution",
  turned: "turned",
  rebound: "rebound",
  above: "above",
  bounce: "bounce",
  quiet: "quiet",
  stretched: "stretched",
  broken: "broken",
  divergence: "divergence",
  flag: "flag",
  distribution: "distribution",
};

function finiteOrNull(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function oneRow(item: unknown): ScoutCandleRow | null {
  if (!Array.isArray(item) && (!item || typeof item !== "object")) return null;
  const tuple = Array.isArray(item) ? item : null;
  const rec = !tuple && item && typeof item === "object" ? (item as Record<string, unknown>) : null;
  const symbol = String(tuple ? tuple[0] : rec?.symbol ?? rec?.s ?? "")
    .trim()
    .toUpperCase();
  if (!symbol || symbol.length > 16) return null;
  const kind = KINDS[String(tuple ? tuple[1] : rec?.kind ?? "")];
  if (!kind) return null;
  const aboveRaw = tuple ? tuple[5] : (rec?.above40w ?? rec?.a);
  const above40w =
    aboveRaw === 1 || aboveRaw === true ? true : aboveRaw === 0 || aboveRaw === false ? false : null;
  const signalScore = finiteOrNull(tuple ? tuple[6] : rec?.signalScore);
  const maskRaw = tuple ? tuple[7] : rec?.signalMask;
  const signalMask = maskRaw === 1 || maskRaw === 2 || maskRaw === 3 ? maskRaw : undefined;
  const weeksRaw = finiteOrNull(tuple ? tuple[8] : rec?.shortHistoryWeeks);
  const shortHistoryWeeks =
    weeksRaw != null && weeksRaw >= 1 && weeksRaw < 40 ? Math.round(weeksRaw) : undefined;
  return {
    symbol,
    kind,
    weeklyRsi: finiteOrNull(tuple ? tuple[2] : (rec?.weeklyRsi ?? rec?.rsi)),
    eightWeekReturn: finiteOrNull(tuple ? tuple[3] : (rec?.eightWeekReturn ?? rec?.r8)),
    belowHigh3y: finiteOrNull(tuple ? tuple[4] : (rec?.belowHigh3y ?? rec?.bh)),
    above40w,
    ...(signalScore != null ? { signalScore } : {}),
    ...(signalMask != null ? { signalMask } : {}),
    ...(shortHistoryWeeks != null ? { shortHistoryWeeks } : {}),
  };
}

/** Expand the desktop scan. Junk becomes null. No scoring. */
export function expandScoutCandle(raw: unknown): ScoutCandleScan | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const source = Array.isArray(rec.rows) ? rec.rows : [];
  const rows: ScoutCandleRow[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    const row = oneRow(item);
    if (!row || seen.has(row.symbol)) continue;
    seen.add(row.symbol);
    rows.push(row);
    if (rows.length >= 2000) break;
  }
  if (rows.length === 0) return null;
  const scanned = finiteOrNull(rec.scanned ?? rec.n);
  const evidence = expandEvidence(rec.ev);
  const daily = expandDaily(rec.dv);
  const dailyEvidence = expandDailyEvidence(rec.dve);
  const swing = expandSwing(rec.sw);
  const dailySignals = expandDailySignals(rec.dse);
  const lab = expandLab(rec.lab);
  const rank = expandScannerRank(rec.rk);
  const coinLab = expandCoinLab(rec.cl);
  return {
    asOf: typeof rec.asOf === "string" ? rec.asOf.slice(0, 40) : "",
    scanned: scanned != null && scanned >= rows.length ? Math.round(scanned) : rows.length,
    rows,
    ...(evidence ? { evidence } : {}),
    ...(daily ? { daily } : {}),
    ...(dailyEvidence ? { dailyEvidence } : {}),
    ...(swing ? { swing } : {}),
    ...(dailySignals ? { dailySignals } : {}),
    ...(lab ? { lab } : {}),
    ...(rank ? { rank } : {}),
    ...(coinLab ? { coinLab } : {}),
  };
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

function expandCurve(raw: unknown): Array<[string, number]> {
  if (!Array.isArray(raw)) return [];
  const out: Array<[string, number]> = [];
  for (const p of raw.slice(0, 400)) {
    if (!Array.isArray(p) || typeof p[0] !== "string" || !DAY.test(p[0])) continue;
    const v = finiteOrNull(p[1]);
    if (v != null) out.push([p[0], v]);
  }
  return out;
}

/** One trend rule on one coin, as the Crypto card and the Labs page show it. */
type CoinRule = {
  id: "sma200" | "wk20";
  name: string;
  rules: string;
  /** Where the coin stands on the rule at the last finished close. */
  now: { in: boolean; since: string; average: number; close: number } | null;
  backtest: {
    from: string;
    years: number;
    /** Coins at the end against simply holding (1 = the same). */
    coinsVsHold: number;
    quarters: number;
    ahead: number;
    level: number;
    behind: number;
    t: number | null;
    holdoutEdge: number | null;
    tradesPerYear: number | null;
    inShare: number | null;
    maxDd: number | null;
    holdMaxDd: number | null;
    proven: boolean;
    /** [day, coins against holding − 1]. */
    curve: Array<[string, number]>;
  } | null;
  live: {
    since: string | null;
    sessions: number;
    coinsVsHold: number | null;
    wholeQuarters: number;
    verdict: string;
    curve: Array<[string, number]>;
  } | null;
};

export type CoinLab = {
  asOf: string;
  /** Assumed cost of one sale or purchase. */
  cost: number;
  frozen: string;
  note: string;
  coins: Array<{ symbol: string; name: string; rules: CoinRule[] }>;
};

const COIN_SYMBOL = /^[A-Z0-9]{2,10}-[A-Z]{3}$/;

/** `cl`: the coin lab (scripts/coin-lab.mjs). Junk coins and rules are dropped. */
export function expandCoinLab(raw: unknown): CoinLab | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const coins: CoinLab["coins"] = [];
  for (const item of Array.isArray(rec.coins) ? rec.coins.slice(0, 6) : []) {
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const symbol = text(c.symbol, 16).toUpperCase();
    if (!COIN_SYMBOL.test(symbol)) continue;
    const rules: CoinRule[] = [];
    for (const r of Array.isArray(c.rules) ? c.rules.slice(0, 4) : []) {
      if (!r || typeof r !== "object") continue;
      const x = r as Record<string, unknown>;
      if (x.id !== "sma200" && x.id !== "wk20") continue;
      const now = x.now && typeof x.now === "object" ? (x.now as Record<string, unknown>) : null;
      const bt = x.backtest && typeof x.backtest === "object" ? (x.backtest as Record<string, unknown>) : null;
      const live = x.live && typeof x.live === "object" ? (x.live as Record<string, unknown>) : null;
      const count = (v: unknown) => Math.max(0, Math.round(finiteOrNull(v) ?? 0));
      const nowSince = now ? text(now.since, 10) : "";
      const avg = now ? finiteOrNull(now.average) : null;
      const close = now ? finiteOrNull(now.close) : null;
      const btFrom = bt ? text(bt.from, 10) : "";
      const ratio = bt ? finiteOrNull(bt.coinsVsHold) : null;
      rules.push({
        id: x.id,
        name: text(x.name, 60),
        rules: text(x.rules, 300),
        now: now && DAY.test(nowSince) && avg != null && close != null ? { in: now.in === true, since: nowSince, average: avg, close } : null,
        backtest:
          bt && DAY.test(btFrom) && ratio != null && ratio > 0
            ? {
                from: btFrom,
                years: finiteOrNull(bt.years) ?? 0,
                coinsVsHold: ratio,
                quarters: count(bt.quarters),
                ahead: count(bt.ahead),
                level: count(bt.level),
                behind: count(bt.behind),
                t: finiteOrNull(bt.t),
                holdoutEdge: finiteOrNull(bt.holdoutEdge),
                tradesPerYear: finiteOrNull(bt.tradesPerYear),
                inShare: finiteOrNull(bt.inShare),
                maxDd: finiteOrNull(bt.maxDd),
                holdMaxDd: finiteOrNull(bt.holdMaxDd),
                proven: bt.proven === true,
                curve: expandCurve(bt.curve),
              }
            : null,
        live: live
          ? {
              since: DAY.test(text(live.since, 10)) ? text(live.since, 10) : null,
              sessions: count(live.sessions),
              coinsVsHold: finiteOrNull(live.coinsVsHold),
              wholeQuarters: count(live.wholeQuarters),
              verdict: text(live.verdict, 300),
              curve: expandCurve(live.curve),
            }
          : null,
      });
    }
    if (rules.length) coins.push({ symbol, name: text(c.name, 40) || symbol, rules });
  }
  if (!coins.length) return null;
  const cost = finiteOrNull(rec.cost);
  return {
    asOf: text(rec.asOf, 40),
    cost: cost != null && cost >= 0 && cost < 0.1 ? cost : 0,
    frozen: DAY.test(text(rec.frozen, 10)) ? text(rec.frozen, 10) : "",
    note: text(rec.note, 300),
    coins,
  };
}

/** A conviction situation key: rank band / volatility third / at the high, on a dip, or deep off it. */
const SITUATION = /^[a-z0-9]+\/v[012]\/(deep|dip|high)$/;

/** `rk`: the market scanner (see scripts/lib/scout-candle.mjs compactScannerRank). Junk rows are dropped. */
export function expandScannerRank(raw: unknown): ScannerRank | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const asOf = typeof rec.d === "string" && DAY.test(rec.d) ? rec.d : null;
  const pool = finiteOrNull(rec.n);
  if (!asOf || pool == null || pool <= 0 || !Array.isArray(rec.r)) return null;
  const rows: ScannerRankRow[] = [];
  const seen = new Set<string>();
  for (const item of rec.r) {
    if (!Array.isArray(item)) continue;
    const symbol = String(item[0] ?? "").trim().toUpperCase();
    const rank = finiteOrNull(item[1]);
    if (!symbol || symbol.length > 16 || rank == null || rank < 1 || seen.has(symbol)) continue;
    seen.add(symbol);
    const situation = typeof item[6] === "string" && SITUATION.test(item[6]) ? item[6] : null;
    rows.push({ symbol, rank: Math.round(rank), mom: finiteOrNull(item[2]), r3: finiteOrNull(item[3]), vol: finiteOrNull(item[4]), offHigh: finiteOrNull(item[5]), situation });
    if (rows.length >= 120) break;
  }
  const ev = Array.isArray(rec.ev) ? rec.ev : [];
  const conviction: Record<string, ScannerConviction> = {};
  if (rec.cv && typeof rec.cv === "object" && !Array.isArray(rec.cv)) {
    for (const [key, v] of Object.entries(rec.cv as Record<string, unknown>)) {
      if (!SITUATION.test(key) || !Array.isArray(v)) continue;
      const score = finiteOrNull(v[0]);
      if (score == null) continue;
      conviction[key] = { score: Math.max(0, Math.min(100, Math.round(score))), expected: finiteOrNull(v[1]), bigWin: finiteOrNull(v[2]), loss: finiteOrNull(v[3]), cases: Math.max(0, Math.round(finiteOrNull(v[4]) ?? 0)), crash: finiteOrNull(v[5]) };
    }
  }
  const xr = Array.isArray(rec.xr) ? rec.xr : null;
  return {
    asOf,
    pool: Math.round(pool),
    list: {
      proven: ev[0] === 1 || ev[0] === true,
      edge: finiteOrNull(ev[1]),
      median: finiteOrNull(ev[2]),
      quartersAhead: finiteOrNull(ev[3]),
      quarters: finiteOrNull(ev[4]),
      holdoutEdge: finiteOrNull(ev[5]),
      net: finiteOrNull(ev[6]),
    },
    conviction,
    rankExit: xr ? { mean: finiteOrNull(xr[0]), t: finiteOrNull(xr[1]), cases: Math.max(0, Math.round(finiteOrNull(xr[2]) ?? 0)), proven: xr[3] === 1 || xr[3] === true } : null,
    rows,
  };
}

/** `lab`: the scanner lab summary. Junk scenarios are dropped. */
function expandLab(raw: unknown): ScannerLab | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const scenarios: ScannerLabScenario[] = [];
  for (const item of Array.isArray(rec.scenarios) ? rec.scenarios.slice(0, 40) : []) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const id = text(s.id, 40);
    if (!/^[a-z0-9-]+$/.test(id)) continue;
    const bt = s.backtest && typeof s.backtest === "object" ? (s.backtest as Record<string, unknown>) : null;
    const live = s.live && typeof s.live === "object" ? (s.live as Record<string, unknown>) : null;
    scenarios.push({
      id,
      version: Math.max(1, Math.round(finiteOrNull(s.version) ?? 1)),
      name: text(s.name, 80),
      hypothesis: text(s.hypothesis, 600),
      rules: text(s.rules, 600),
      control: s.control === true,
      backtest: bt
        ? {
            from: text(bt.from, 12) || null,
            quarters: Math.max(0, Math.round(finiteOrNull(bt.quarters) ?? 0)),
            edge: finiteOrNull(bt.edge),
            median: finiteOrNull(bt.median),
            net: finiteOrNull(bt.net),
            netWins: Math.max(0, Math.round(finiteOrNull(bt.netWins) ?? 0)),
            worstNet: finiteOrNull(bt.worstNet),
            holdoutEdge: finiteOrNull(bt.holdoutEdge),
            tradesPerQuarter: finiteOrNull(bt.tradesPerQuarter),
            proven: bt.proven === true,
            curve: expandCurve(bt.curve),
          }
        : null,
      live: live
        ? {
            since: text(live.since, 12) || null,
            sessions: Math.max(0, Math.round(finiteOrNull(live.sessions) ?? 0)),
            total: finiteOrNull(live.total),
            vsMarket: finiteOrNull(live.vsMarket),
            netVsMarket: finiteOrNull(live.netVsMarket),
            wholeQuarters: Math.max(0, Math.round(finiteOrNull(live.wholeQuarters) ?? 0)),
            verdict: text(live.verdict, 300),
            holdings: Array.isArray(live.holdings) ? live.holdings.slice(0, 20).map((h) => text(h, 16)).filter(Boolean) : [],
            curve: expandCurve(live.curve),
          }
        : null,
      notes: Array.isArray(s.notes)
        ? s.notes.slice(0, 5).flatMap((n) => {
            if (!n || typeof n !== "object") return [];
            const r = n as Record<string, unknown>;
            return [{ at: text(r.at, 10), text: text(r.text, 400) }];
          })
        : [],
    });
  }
  if (scenarios.length === 0) return null;
  return { asOf: text(rec.asOf, 40), rule: text(rec.rule, 300), scenarios };
}

const RULE_KEY = /^\d{2}\/\d{2}\/\d{1,3}$/;

/** `sw`: r = rule → [open, cases, mean, t, quarters, first quarter, win]; h = symbol → rule → [cases, mean, win]. */
function expandSwing(raw: unknown): ScoutSwingEvidence | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const rules: ScoutSwingEvidence["rules"] = {};
  if (rec.r && typeof rec.r === "object") {
    for (const [key, value] of Object.entries(rec.r as Record<string, unknown>)) {
      if (!RULE_KEY.test(key) || !Array.isArray(value)) continue;
      const n = finiteOrNull(value[1]);
      rules[key] = {
        open: value[0] === 1 || value[0] === true,
        n: n != null && n >= 0 ? Math.round(n) : 0,
        mean: finiteOrNull(value[2]),
        t: finiteOrNull(value[3]),
        quarters: Math.max(0, Math.round(finiteOrNull(value[4]) ?? 0)),
        from: typeof value[5] === "string" ? value[5].slice(0, 7) : null,
        win: finiteOrNull(value[6]),
      };
    }
  }
  if (Object.keys(rules).length === 0) return null;
  const byName: ScoutSwingEvidence["byName"] = {};
  if (rec.h && typeof rec.h === "object") {
    for (const [sym, per] of Object.entries(rec.h as Record<string, unknown>)) {
      const symbol = sym.trim().toUpperCase();
      if (!symbol || symbol.length > 16 || !per || typeof per !== "object") continue;
      const out: Record<string, ScoutSwingNameEvidence> = {};
      for (const [key, value] of Object.entries(per as Record<string, unknown>)) {
        if (!RULE_KEY.test(key) || !Array.isArray(value)) continue;
        const n = finiteOrNull(value[0]);
        out[key] = { n: n != null && n >= 0 ? Math.round(n) : 0, mean: finiteOrNull(value[1]), win: finiteOrNull(value[2]) };
      }
      if (Object.keys(out).length > 0) byName[symbol] = out;
    }
  }
  return { rules, byName };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `dv`: [symbol, u|d, sessions ago, RSI 1, RSI 2, price 1, price 2, day 1, day 2, rank]. Junk is dropped. */
function expandDaily(raw: unknown): ScoutDailyDivergence[] | null {
  if (!Array.isArray(raw)) return null;
  const out: ScoutDailyDivergence[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!Array.isArray(item)) continue;
    const symbol = String(item[0] ?? "").trim().toUpperCase();
    const side = item[1] === "u" ? "bullish" : item[1] === "d" ? "bearish" : null;
    const ago = finiteOrNull(item[2]);
    if (!symbol || symbol.length > 16 || !side || ago == null || ago < 0 || seen.has(symbol)) continue;
    seen.add(symbol);
    const day = (v: unknown) => (typeof v === "string" && DAY.test(v) ? v : null);
    out.push({
      symbol,
      side,
      sessionsAgo: Math.round(ago),
      firstRsi: finiteOrNull(item[3]),
      secondRsi: finiteOrNull(item[4]),
      firstPrice: finiteOrNull(item[5]),
      secondPrice: finiteOrNull(item[6]),
      firstDay: day(item[7]),
      secondDay: day(item[8]),
      signalScore: side === "bullish" ? Math.max(0, finiteOrNull(item[9]) ?? 0) : 0,
    });
    if (out.length >= 300) break;
  }
  return out.length > 0 ? out : null;
}

/** [open, cases, edge, t, quarters, first quarter, excess, after costs, ordinary day]. */
function oneDailyEvidence(value: unknown): ScoutDivergenceEvidence | null {
  if (!Array.isArray(value)) return null;
  const n = finiteOrNull(value[1]);
  return {
    open: value[0] === 1 || value[0] === true,
    n: n != null && n >= 0 ? Math.round(n) : 0,
    edge: finiteOrNull(value[2]),
    t: finiteOrNull(value[3]),
    quarters: Math.max(0, Math.round(finiteOrNull(value[4]) ?? 0)),
    from: typeof value[5] === "string" ? value[5].slice(0, 7) : null,
    excess: finiteOrNull(value[6]),
    net: finiteOrNull(value[7]),
    anyDay: finiteOrNull(value[8]),
  };
}

/** `dse`: signal id → the same evidence tuple as `dve`. Junk ids are dropped. */
function expandDailySignals(raw: unknown): Record<string, ScoutDivergenceEvidence> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, ScoutDivergenceEvidence> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z0-9-]{3,32}$/.test(id)) continue;
    const ev = oneDailyEvidence(value);
    if (ev) out[id] = ev;
    if (Object.keys(out).length >= 64) break;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** `dve`: u / d → [open, cases, edge, t, quarters, first quarter, excess, after costs, ordinary day]. */
function expandDailyEvidence(raw: unknown): ScoutCandleScan["dailyEvidence"] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const one = oneDailyEvidence;
  const bullish = one(rec.u);
  const bearish = one(rec.d);
  if (!bullish && !bearish) return null;
  return { ...(bullish ? { bullish } : {}), ...(bearish ? { bearish } : {}) };
}

/** `ev`: kind → [open, cases, mean, t, quarters, first quarter]. Junk is dropped. */
function expandEvidence(raw: unknown): ScoutCandleScan["evidence"] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Partial<Record<ScoutCandleKind, ScoutCandleEvidence>> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const kind = KINDS[key];
    if (!kind || !Array.isArray(value)) continue;
    const n = finiteOrNull(value[1]);
    out[kind] = {
      open: value[0] === 1 || value[0] === true,
      n: n != null && n >= 0 ? Math.round(n) : 0,
      mean: finiteOrNull(value[2]),
      t: finiteOrNull(value[3]),
      quarters: Math.max(0, Math.round(finiteOrNull(value[4]) ?? 0)),
      from: typeof value[5] === "string" ? value[5].slice(0, 7) : null,
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}
