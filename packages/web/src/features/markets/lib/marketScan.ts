/**
 * The Market scan card's content, from the nightly scan: the momentum list's
 * buy candidates (shares you do not own) ordered by conviction, and where
 * each of your holdings stands. Every line says what history shows in plain
 * words (evidenceCopy.ts). Candidates to check, not advice.
 *
 * The list itself is the scanner lab's "Momentum top 10" (the same buffered
 * rule the backtest tests); without the lab, the top 10 of today's ranking.
 */

import { momentumStatus, todaysList } from "@investment-tracker/engine";
import { VERDICT_LABEL, vsMarketText } from "@/features/markets/lib/evidenceCopy";
import type { ScannerConviction, ScannerRank, ScannerRankRow, ScoutCandleScan } from "./scoutCandleTypes";

/** The scanner lab scenario the card follows. */
const LIST_SCENARIO = "mom10";

type ScanBuy = {
  symbol: string;
  /** Today's rank (ties in conviction go to the stronger share). */
  rank: number | null;
  conviction: number | null;
  /** "Top 1% of 494 · up 320% over the year · up 45% in 3 months · swings a lot · 12% off its high" */
  facts: string;
  /** "Similar past cases: …" */
  history: string | null;
};

export type HoldingStatus = "strong" | "fine" | "faded" | "unranked";

type ScanHolding = {
  symbol: string;
  status: HoldingStatus;
  /** "Rank 12 of 494, in the scanner's top 30" */
  headline: string;
  facts: string | null;
};

type MarketScanView = {
  asOf: string;
  pool: number;
  /** The list's track record, one plain sentence with its caveat. */
  listEvidence: string;
  buys: ScanBuy[];
  holdings: ScanHolding[];
  /** What a "momentum faded" holding's evidence says, once for the card. */
  fadedEvidence: string | null;
};

function pct(fraction: number): string {
  const v = Math.abs(fraction * 100);
  return `${v < 10 ? v.toFixed(1) : v.toFixed(0)}%`;
}

function move(fraction: number | null, span: string): string | null {
  if (fraction == null) return null;
  return `${fraction >= 0 ? "up" : "down"} ${pct(fraction)} ${span}`;
}

/** "Top 1%", "Top 12%", or "Bottom 9%" past halfway: the share's place in today's pool. */
export function topShare(rank: number, pool: number): string {
  const share = Math.max(1, Math.ceil((rank / pool) * 100));
  if (share <= 50) return `Top ${share}%`;
  return `Bottom ${Math.max(1, Math.ceil(((pool - rank + 1) / pool) * 100))}%`;
}

function swingWord(vol: number | null): string | null {
  if (vol == null) return null;
  if (vol >= 0.5) return "swings a lot";
  if (vol >= 0.3) return "swings a fair amount";
  return "steady";
}

function factsFor(row: ScannerRankRow, pool: number): string {
  return [
    `${topShare(row.rank, pool)} of ${pool.toLocaleString("en-GB")}`,
    move(row.mom, "over the year"),
    move(row.r3, "in 3 months"),
    swingWord(row.vol),
    row.offHigh != null && row.offHigh >= 0.02 ? `${pct(row.offHigh)} off its high` : row.offHigh != null ? "at its high" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Similar past cases: 5.6% better than the market a quarter after costs; 1 in 5 became big winners; 43% lost (128 cases)." */
export function historyLine(c: ScannerConviction): string | null {
  if (c.expected == null || c.cases <= 0) return null;
  const big =
    c.bigWin != null && c.bigWin > 0
      ? `${c.bigWin >= 0.095 ? `1 in ${Math.max(2, Math.round(1 / c.bigWin))}` : `${Math.round(c.bigWin * 100)}%`} became big winners (30%+ ahead)`
      : "none became a big winner";
  const lost = c.loss != null ? `${Math.round(c.loss * 100)}% trailed the market` : null;
  const fell =
    c.crash != null && c.crash > 0
      ? `${c.crash >= 0.095 ? `1 in ${Math.max(2, Math.round(1 / c.crash))}` : `${Math.round(c.crash * 100)}%`} trailed it by 30% or more`
      : null;
  const gain = vsMarketText(c.expected).replace(/^did /, "");
  return `Similar past cases: ${gain} a quarter on average after costs; ${[big, lost, fell].filter(Boolean).join("; ")} (${c.cases.toLocaleString("en-GB")} cases).`;
}

function listEvidenceLine(rank: ScannerRank): string {
  const l = rank.list;
  if (l.median == null || l.quarters == null) return `${VERDICT_LABEL.unproven}: not enough past quarters to judge the list.`;
  const head = l.proven ? VERDICT_LABEL.proven : VERDICT_LABEL.unproven;
  const ahead = l.quartersAhead != null ? `beat the average share in ${l.quartersAhead} of ${l.quarters} past quarters` : "was tested";
  return (
    `${head}: in ten years of prices this list ${ahead}, by ${pct(l.median)} in a typical quarter after your dealing costs. ` +
    "Past results are flattered because today's index members include the shares that rose into them."
  );
}

function fadedLine(rank: ScannerRank): string | null {
  const x = rank.rankExit;
  if (!x || x.mean == null || x.cases <= 0) return null;
  const head = x.proven ? VERDICT_LABEL.proven : VERDICT_LABEL.unproven;
  return `The sell signal on its own: ${head.toLowerCase()}. In ${x.cases.toLocaleString("en-GB")} past cases, shares that fell to the bottom 30% ${vsMarketText(x.mean).replace("the market", "shares still in the top half")} over the next quarter${x.proven ? "" : ", too small a gap to rely on"}.`;
}

/**
 * @param heldSymbols tickers you hold (any case)
 */
export function buildMarketScan(scan: ScoutCandleScan | null, heldSymbols: readonly string[]): MarketScanView | null {
  const rank = scan?.rank;
  if (!rank || rank.rows.length === 0) return null;
  const held = new Set(heldSymbols.map((s) => s.toUpperCase()));
  const bySymbol = new Map(rank.rows.map((r) => [r.symbol, r]));
  const listSymbols = todaysList(scan?.lab?.scenarios.find((s) => s.id === LIST_SCENARIO)?.live?.holdings, rank.rows);
  const conviction = (row: ScannerRankRow | undefined): ScannerConviction | null =>
    row?.situation ? (rank.conviction[row.situation] ?? null) : null;

  const buys: ScanBuy[] = listSymbols
    .filter((s) => !held.has(s))
    .map((symbol) => {
      const row = bySymbol.get(symbol);
      const c = conviction(row);
      return {
        symbol,
        rank: row?.rank ?? null,
        conviction: c?.score ?? null,
        facts: row ? factsFor(row, rank.pool) : "Not in today's ranking",
        history: c ? historyLine(c) : null,
      };
    })
    .sort((a, b) => (b.conviction ?? -1) - (a.conviction ?? -1) || (a.rank ?? Infinity) - (b.rank ?? Infinity));

  const holdings: ScanHolding[] = [...held]
    .sort()
    .map((symbol) => holdingInScan(rank, bySymbol.get(symbol), symbol))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.symbol.localeCompare(b.symbol));

  return {
    asOf: rank.asOf,
    pool: rank.pool,
    listEvidence: listEvidenceLine(rank),
    buys,
    holdings,
    fadedEvidence: holdings.some((h) => h.status === "faded") ? fadedLine(rank) : null,
  };
}

const ORDER: Record<HoldingStatus, number> = { faded: 0, strong: 1, fine: 2, unranked: 3 };

/** Where one share stands in today's ranking. */
function holdingInScan(rank: ScannerRank, row: ScannerRankRow | undefined, symbol: string): ScanHolding {
  if (!row) {
    return { symbol, status: "unranked", headline: "No signal: not among the ~500 large shares the scanner ranks (too small, too new, or not listed there)", facts: null };
  }
  const of = `of ${rank.pool.toLocaleString("en-GB")}`;
  const status = momentumStatus(row.rank, rank.pool);
  const headline = {
    strong: `Rank ${row.rank} ${of}, in the top 30: the scanner would keep it${row.rank <= 10 ? " (and would buy it today)" : ""}`,
    fine: `Rank ${row.rank} ${of}, mid-pack: neither a buy nor a sell signal`,
    faded: `Rank ${row.rank} ${of}, in the bottom 30%: the scanner's sell signal, not proven on its own`,
  }[status];
  return { symbol, status, headline, facts: factsFor(row, rank.pool) };
}

/**
 * The holding page's market-scan line: where this share stands today and,
 * when its momentum has faded, what history says about selling on that.
 * Null without a published ranking.
 */
export function scanLineFor(scan: ScoutCandleScan | null, symbol: string): { headline: string; status: HoldingStatus; evidence: string | null } | null {
  const rank = scan?.rank;
  if (!rank || rank.rows.length === 0) return null;
  const sym = symbol.toUpperCase();
  const h = holdingInScan(rank, rank.rows.find((r) => r.symbol === sym), sym);
  return { headline: h.headline, status: h.status, evidence: h.status === "faded" ? fadedLine(rank) : null };
}
