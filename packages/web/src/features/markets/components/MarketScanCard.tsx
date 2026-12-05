/**
 * Market scan (Ideas): the momentum list's buy candidates you do not own,
 * ordered by conviction, and where each holding stands in today's ranking.
 * Candidates to check, not advice; the live record is on Labs.
 */

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { buildMarketScan, type HoldingStatus } from "@/features/markets/lib/marketScan";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import { holdingKey } from "@/features/markets/lib/portfolioTypes";
import type { ScoutCandleScan } from "@/features/markets/lib/scoutCandleTypes";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { formatDateShort } from "@/shared/format";
import { Card, CardHeader, Chip } from "@/shared/ui";

/** What the scanner's own rules would do with each holding, in one word. */
const STATUS: Record<HoldingStatus, { label: string; tone: "positive" | "neutral" | "warn" }> = {
  strong: { label: "Keep", tone: "positive" },
  fine: { label: "No signal", tone: "neutral" },
  faded: { label: "Sell signal", tone: "warn" },
  unranked: { label: "Not scanned", tone: "neutral" },
};

/** Tickers the household holds, resolved the way the rest of the site does. */
function useHeldSymbols(): string[] {
  const { openHoldings, getHoldingOverride } = usePortfolio();
  return useMemo(() => {
    const out = new Set<string>();
    for (const h of openHoldings) {
      const ovr = getHoldingOverride(holdingKey(h.owner, h.account, h.stock));
      const sym = (resolveHoldingTickerMeta(h.stock, ovr)?.ticker ?? ovr?.yahooTicker ?? "").trim().toUpperCase();
      if (sym) out.add(sym);
    }
    return [...out];
  }, [openHoldings, getHoldingOverride]);
}

function holdingHref(symbol: string): string {
  return `/markets/holding/${encodeURIComponent(symbol)}`;
}

export function MarketScanCard({ scan }: { scan: ScoutCandleScan | null }) {
  const held = useHeldSymbols();
  const view = useMemo(() => buildMarketScan(scan, held), [scan, held]);
  if (!view) {
    return (
      <div data-testid="market-scan">
        <Card className="mb-4">
          <CardHeader title="Market scan" meta="Fills in after the next nightly run" />
          <p className="text-sm text-[var(--color-muted)]">
            Every night about 500 large shares across the US, UK and Europe are ranked on how much they rose over
            the last year. The top of the list, and where your holdings stand, will show here.
          </p>
        </Card>
      </div>
    );
  }
  return (
    <div data-testid="market-scan">
    <Card className="mb-4 space-y-4">
      <CardHeader
        title="Market scan"
        meta={`${view.pool.toLocaleString("en-GB")} shares ranked on ${formatDateShort(view.asOf)} · updated nightly`}
      />
      <p className="text-xs leading-relaxed text-[var(--color-ink-secondary)]">{view.listEvidence}</p>

      <section aria-label="Buy candidates">
        <h3 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">Buy candidates</h3>
        {view.buys.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">You already hold every share on the list.</p>
        ) : (
          <ol className="space-y-2">
            {view.buys.map((b) => (
              <li key={b.symbol} className="flex gap-3 rounded-[var(--radius-md)] border border-[var(--color-line)] p-3">
                <div
                  className="flex w-[4.5rem] shrink-0 flex-col items-center self-start rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] px-1 py-2"
                  title="Conviction 0–100: how past cases in the same situation did, against all past top-ranked cases"
                >
                  <span className="text-xl font-semibold tabular leading-none text-[var(--color-ink)]">
                    {b.conviction ?? "–"}
                  </span>
                  <span className="mt-1 text-[10px] text-[var(--color-muted)]">conviction</span>
                </div>
                <div className="min-w-0">
                  <Link to={holdingHref(b.symbol)} className="text-sm font-semibold text-[var(--color-ink)] hover:underline">
                    {b.symbol}
                  </Link>
                  <p className="text-xs text-[var(--color-ink-secondary)]">{b.facts}</p>
                  {b.history ? <p className="mt-0.5 text-xs text-[var(--color-muted)]">{b.history}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {view.holdings.length > 0 ? (
        <section aria-label="Your holdings in the scan">
          <h3 className="text-sm font-semibold text-[var(--color-ink)]">Your holdings</h3>
          <p className="mb-2 text-xs text-[var(--color-muted)]">
            What the scanner's rules would do with each one: <strong className="font-semibold text-[var(--color-positive)]">Keep</strong>{" "}
            (top 30 for momentum), <strong className="font-semibold text-[var(--color-ink-secondary)]">No signal</strong> (mid-pack),{" "}
            <strong className="font-semibold text-[var(--color-warn)]">Sell signal</strong> (bottom 30%, not proven on its own). Not advice.
          </p>
          <ul className="space-y-1.5">
            {view.holdings.map((h) => (
              <li key={h.symbol} className="text-xs">
                <p className="flex flex-wrap items-center gap-1.5">
                  <Chip tone={STATUS[h.status].tone}>{STATUS[h.status].label}</Chip>
                  <Link to={holdingHref(h.symbol)} className="font-semibold text-[var(--color-ink)] hover:underline">
                    {h.symbol}
                  </Link>
                  <span className="text-[var(--color-ink-secondary)]">{h.headline}</span>
                </p>
                {h.facts ? <p className="mt-0.5 pl-1 text-[var(--color-muted)]">{h.facts}</p> : null}
              </li>
            ))}
          </ul>
          {view.fadedEvidence ? <p className="mt-2 text-xs text-[var(--color-muted)]">{view.fadedEvidence}</p> : null}
        </section>
      ) : null}

      <p className="text-xs text-[var(--color-muted)]">
        Candidates to check, not advice.{" "}
        <Link to="/markets/labs" className="font-semibold text-[var(--color-accent)] hover:underline">
          How this list is doing live →
        </Link>
      </p>
    </Card>
    </div>
  );
}
