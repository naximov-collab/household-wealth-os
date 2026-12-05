/** Weekly scan after the Worker has expanded the desktop column. */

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
  eightWeekReturn: number | null;
  belowHigh3y: number | null;
  above40w: boolean | null;
  /** Desktop rank. Higher is a cleaner weekly match. Absent on older columns. */
  signalScore?: number;
  /** 1 divergence, 2 flag, 3 both. Absent when the column has no mask. */
  signalMask?: 1 | 2 | 3;
  /** Weeks of history when under 40: a recent listing read on less history. */
  shortHistoryWeeks?: number;
};

/** What history says about one weekly verdict: 26 weeks, against the index. */
export type ScoutCandleEvidence = {
  /** True only when the edge passed the test (t ≥ 2, earlier and later years agree). */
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

export type ScoutCandleScan = {
  asOf: string;
  scanned: number;
  rows: ScoutCandleRow[];
  /** Absent until the home computer has published the weekly backtest. */
  evidence?: Partial<Record<ScoutCandleKind, ScoutCandleEvidence>>;
  /** Daily RSI divergences: bullish for any name, bearish for holdings. */
  daily?: ScoutDailyDivergence[];
  dailyEvidence?: { bullish?: ScoutDivergenceEvidence; bearish?: ScoutDivergenceEvidence };
  /** Daily-candle signals (MACD, crosses, breakouts, formations, candles…): signal id → evidence. */
  dailySignals?: Record<string, ScoutDivergenceEvidence>;
  /** The scanner lab: scenarios, backtests and live records (Labs page). */
  lab?: ScannerLab;
  /** The market scanner's ranking for the Market scan card. */
  rank?: ScannerRank;
  /** Bitcoin and Ether trend rules (Crypto cards, Labs). */
  coinLab?: CoinLab;
  /** The swing-trim backtest: per rule, and per holding. */
  swing?: ScoutSwingEvidence;
};

/** One share in the market scanner's ranking. */
export type ScannerRankRow = {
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
export type ScannerConviction = {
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

/** One scanner-lab scenario as the Labs page shows it. */
export type ScannerLabScenario = {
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

/** One trend rule on one coin, as the Crypto card and the Labs page show it. */
export type CoinRule = {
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
