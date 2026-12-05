/**
 * One coin on the Crypto page: what is held, then what the weekly chart says
 * (add, hold, wait, exit or trend broken — the same reading Scout gives held
 * shares) and whether the price is rising or falling, with a link to the
 * coin's own page. Bitcoin and Ether also show where they stand against their
 * 200-day average, with what selling below it has done to the coin count.
 */

import { Link } from "react-router-dom";
import {
  cryptoMarketValue,
  cryptoUnrealised,
  type CryptoPosition,
} from "@investment-tracker/core";
import type { LongCandleRead } from "@investment-tracker/engine";
import { Button, Card, Chip, Money } from "@/shared/ui";
import { gbp, pct, qty } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import { coinDirection } from "@/features/crypto/lib/coinReads";
import { cryptoChartSymbol } from "@/features/crypto/lib/cryptoPrices";
import { heldVerdict, type HeldCandleAction } from "@/features/markets/lib/scoutCandle";
import type { CoinRule, ScoutCandleEvidence, ScoutCandleKind } from "@/features/markets/lib/scoutCandleTypes";
import { trendLine, trendRecord, trendVerdict } from "@/features/crypto/lib/coinTrendCopy";

/** Published backtest per weekly verdict, from Scout's weekly scan. */
type CandleEvidence = Partial<Record<ScoutCandleKind, ScoutCandleEvidence>> | undefined;

const ACTION_TONE: Record<
  Exclude<HeldCandleAction, "hold">,
  "accent" | "warn" | "negative"
> = {
  add: "accent",
  wait: "warn",
  exit: "negative",
  weak: "negative",
};

function CoinRead({
  read,
  loading,
  symbol,
  evidence,
}: {
  read: LongCandleRead | null | undefined;
  loading: boolean;
  symbol: string;
  evidence: CandleEvidence;
}) {
  const to = `/markets/holding/${encodeURIComponent(symbol)}`;
  const open = (
    <Link
      to={to}
      className="text-xs font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
    >
      Open coin page →
    </Link>
  );
  if (!read) {
    return (
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-[var(--color-line)] pt-3">
        <p className="text-xs text-[var(--color-muted)]">
          {loading
            ? "Reading the weekly chart…"
            : "No weekly read yet. About two years of daily prices are needed."}
        </p>
        {open}
      </div>
    );
  }
  // Same verdict, wording and "Watch" rule as Scout: a verdict the backtest
  // does not back is a grey watch item, not an action.
  const both = read.signals.includes("divergence") && read.signals.includes("flag");
  const verdict = heldVerdict(
    { kind: read.kind, signalMask: both ? 3 : undefined },
    evidence?.[read.kind],
  );
  const label = verdict?.label ?? read.label;
  const sentence = verdict?.sentence ?? read.sentence;
  const tone = !verdict || verdict.unproven ? "neutral" : ACTION_TONE[verdict.action];
  const direction = coinDirection(read);
  const chips: string[] = [];
  if (read.above40w != null) {
    chips.push(read.above40w ? "Above 40-week average" : "Below 40-week average");
  }
  if (read.belowHigh3y != null) {
    chips.push(`${(read.belowHigh3y * 100).toFixed(0)}% under the 3-year high`);
  }
  if (read.weeklyRsi != null) chips.push(`Weekly RSI ${read.weeklyRsi.toFixed(0)}`);

  return (
    <div
      className="mt-3 space-y-2 border-t border-[var(--color-line)] pt-3"
      data-coin-read={symbol}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={tone}>{label}</Chip>
        {direction && read.eightWeekReturn != null ? (
          <Chip
            tone={direction === "Rising" ? "positive" : direction === "Falling" ? "negative" : "neutral"}
          >
            {direction === "Rising" ? "▲ " : direction === "Falling" ? "▼ " : ""}
            {direction} · {pct(read.eightWeekReturn * 100, 1)} in 8 weeks
          </Chip>
        ) : null}
      </div>
      <p className="text-sm leading-relaxed text-[var(--color-ink)]">{sentence}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <Chip key={c} tone="neutral">
              {c}
            </Chip>
          ))}
        </div>
        {open}
      </div>
    </div>
  );
}

/** Where the coin stands against its trend line, and the rule's record. Not a buy or sell call. */
function CoinTrend({ rule, cost }: { rule: CoinRule; cost: number }) {
  const line = trendLine(rule);
  if (!line) return null;
  return (
    <div className="mt-3 border-t border-[var(--color-line)] pt-3 text-xs" data-testid="coin-trend">
      <p className="text-sm text-[var(--color-ink)]">
        <span className="font-semibold">Trend: </span>
        {line}.
      </p>
      <p className="mt-1 text-[var(--color-ink-secondary)]">
        <span className="font-semibold text-[var(--color-ink)]">{trendVerdict(rule)}. </span>
        {trendRecord(rule, cost)}{" "}
        <Link to="/markets/labs" className="font-semibold text-[var(--color-accent)] hover:underline">
          Live record on Labs →
        </Link>
      </p>
    </div>
  );
}

export function CryptoPositionCard({
  position: p,
  read,
  loading,
  evidence,
  trend,
  trendCost = 0,
  readOnly,
  onEdit,
  onDelete,
}: {
  position: CryptoPosition;
  read: LongCandleRead | null | undefined;
  loading: boolean;
  evidence: CandleEvidence;
  /** The coin's 200-day trend rule from the coin lab (Bitcoin and Ether only). */
  trend?: CoinRule | null;
  /** The cost each way the coin lab assumes. */
  trendCost?: number;
  readOnly: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const mv = cryptoMarketValue(p);
  const u = cryptoUnrealised(p);
  const symbol = cryptoChartSymbol(p.asset).toUpperCase();
  return (
    <Card>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <div className="min-w-0">
          <h3 className="font-semibold">
            <Link
              to={`/markets/holding/${encodeURIComponent(symbol)}`}
              className="hover:text-[var(--color-accent)] hover:underline"
            >
              {p.label || p.asset}
            </Link>{" "}
            <span className="text-sm font-normal text-[var(--color-muted)]">{p.asset}</span>
          </h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Chip>{personLabel(p.person)}</Chip>
            {p.venue ? <Chip>{p.venue}</Chip> : null}
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Quantity</dt>
              <dd className="font-medium tabular">{qty(p.quantity, 8)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Value</dt>
              <dd className="font-medium tabular">{gbp(mv, 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Cost</dt>
              <dd className="font-medium tabular">{gbp(p.costGbp, 0)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Unrealised gain</dt>
              <dd>
                <Money value={u} size="sm" signed />
              </dd>
            </div>
          </dl>
        </div>
        {!readOnly ? (
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" size="sm" onClick={onEdit}>
              Edit position
            </Button>
            <Button variant="danger" size="sm" onClick={onDelete}>
              Delete position
            </Button>
          </div>
        ) : null}
      </div>
      <CoinRead read={read} loading={loading} symbol={symbol} evidence={evidence} />
      {trend ? <CoinTrend rule={trend} cost={trendCost} /> : null}
    </Card>
  );
}
