/**
 * Performance: looking back at your own trades. What your buys did over the
 * next year against their market, what your sold shares did afterwards, how
 * your winning buys looked on the day, and how much of the gain came from the
 * top three names. Looking back, not a forecast.
 */

import type { OwnTradesSummary, TradeOutcome } from "@/features/markets/lib/ownTrades";
import { formatDateShort } from "@/shared/format";
import { Card, CardHeader } from "@/shared/ui";

function pct(fraction: number): string {
  const v = Math.abs(fraction * 100);
  return `${v < 10 ? v.toFixed(1) : v.toFixed(0)}%`;
}

function vsText(fraction: number): string {
  return `${pct(fraction)} ${fraction >= 0 ? "ahead of" : "behind"} the market`;
}

function signed(fraction: number): string {
  return `${fraction >= 0 ? "+" : "−"}${pct(fraction)}`;
}

function riseText(mom: number | null): string {
  if (mom == null) return "unknown";
  return `${mom >= 0 ? "up" : "down"} ${pct(mom)}`;
}

function share(n: number, of: number): string {
  return `${n} of ${of}`;
}

function OutcomeRow({ o }: { o: TradeOutcome }) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-xs">
      <span className="min-w-0 truncate text-[var(--color-ink)]">
        {o.stock} <span className="text-[var(--color-muted)]">· {formatDateShort(o.date)}</span>
      </span>
      <span className="shrink-0 tabular">
        <span className={o.vs.m12! >= 0 ? "text-[var(--color-positive)]" : "text-[var(--color-negative)]"}>
          {o.year ? signed(o.year.share) : vsText(o.vs.m12!)}
        </span>
        {o.year ? <span className="text-[var(--color-muted)]"> · market {signed(o.year.market)}</span> : null}
      </span>
    </li>
  );
}

export function OwnTradesCard({
  summary,
  topThree,
  unpriced,
  state,
}: {
  summary: OwnTradesSummary;
  /** Share of the total gain from the three biggest contributors. */
  topThree: number | null;
  unpriced: string[];
  state: "none" | "loading" | "ready";
}) {
  const { buys, sells, profile } = summary;
  if (state !== "ready" || (buys.measured === 0 && sells.measured === 0)) {
    const meta =
      state === "none"
        ? "No trade history yet: import your Hargreaves Lansdown transaction history to see this."
        : state === "loading"
          ? "Loading ten years of prices…"
          : "None of your trades is a year old yet, or none has a price history.";
    return (
      <Card className="mb-5">
        <CardHeader title="Your trades, looking back" meta={meta} />
      </Card>
    );
  }
  const w = profile.winners;
  const o = profile.others;
  return (
    <Card className="mb-5 space-y-3" >
      <CardHeader title="Your trades, looking back" meta="Against each share's own market, dividends included" />
      <ul className="space-y-1.5 text-sm text-[var(--color-ink-secondary)]">
        {buys.measured > 0 ? (
          <li>
            <strong className="text-[var(--color-ink)]">{share(buys.beat, buys.measured)}</strong> of your buys beat the market over the next 12 months
            {buys.median != null ? `; the typical buy finished ${vsText(buys.median)}` : ""}.
          </li>
        ) : null}
        {topThree != null ? (
          <li>
            {topThree > 1 ? (
              <>
                Your three biggest winners made <strong className="text-[var(--color-ink)]">more than your whole gain</strong> ({pct(topThree)} of it): the rest of your shares lost money overall.
              </>
            ) : (
              <>
                <strong className="text-[var(--color-ink)]">{pct(topThree)}</strong> of your total gain came from your three biggest winners.
              </>
            )}
          </li>
        ) : null}
        {w.n > 0 && o.n > 0 ? (
          <li>
            On the day you bought, your winners were typically {riseText(w.mom)} over the year before (the rest {riseText(o.mom)}), and{" "}
            {w.aboveAvg != null ? `${Math.round(w.aboveAvg * 100)}%` : "–"} were above their 40-week average (the rest{" "}
            {o.aboveAvg != null ? `${Math.round(o.aboveAvg * 100)}%` : "–"}).
          </li>
        ) : null}
        {sells.measured > 0 ? (
          <li>
            <strong className="text-[var(--color-ink)]">{share(sells.keptRising, sells.measured)}</strong> of the shares you sold went on to beat the market over the next 12 months.
          </li>
        ) : null}
      </ul>
      {summary.best.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <section aria-label="Best buys">
            <h3 className="mb-1 text-xs font-semibold text-[var(--color-ink)]">Best buys: the share and its market over the next 12 months</h3>
            <ul className="space-y-1">
              {summary.best.map((t) => (
                <OutcomeRow key={`${t.stock}${t.date}`} o={t} />
              ))}
            </ul>
          </section>
          <section aria-label="Worst buys">
            <h3 className="mb-1 text-xs font-semibold text-[var(--color-ink)]">Worst buys: the share and its market over the next 12 months</h3>
            <ul className="space-y-1">
              {summary.worst.map((t) => (
                <OutcomeRow key={`${t.stock}${t.date}`} o={t} />
              ))}
            </ul>
          </section>
        </div>
      ) : null}
      <p className="text-xs text-[var(--color-muted)]">
        What each share did in the year after you bought it, whether or not you still held it. Looking back, not a forecast: a few hundred trades show what worked for you, not a rule that will keep working.
        {unpriced.length > 0 ? ` No price history for ${unpriced.slice(0, 6).join(", ")}${unpriced.length > 6 ? "…" : ""}, so they are left out.` : ""}
      </p>
    </Card>
  );
}
