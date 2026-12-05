/**
 * Top of a holding page — what a tap on a phone alert needs first:
 * today's alert (if one fired), the last close and its move, and what the
 * household holds. Detail (trend signals, decide, facts) follows below.
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { finishedBars, longCandleRead, type DailyBar } from "@investment-tracker/engine";
import { EquityCurveChart } from "@/features/markets/components/EquityCurveChart";
import {
  fetchFiredAlerts,
  type FiredAlert,
} from "@/features/settings/lib/phoneAlerts";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { OwnerChip, AccountChip } from "@/shared/OwnerChip";
import type { OwnerTag } from "@/features/markets/lib/portfolioTypes";
import { cn, formatDateShort, gbp, pct } from "@/shared/format";
import { Card, Money } from "@/shared/ui";

/** Hargreaves Lansdown share search for a Yahoo symbol (VWRL.L → VWRL). */
function hlSearchUrl(symbol: string): string {
  const base = symbol.split(".")[0].replace(/[^A-Za-z0-9-]/g, "");
  return `https://www.hl.co.uk/shares/search-for-investments?stock_search_input=${encodeURIComponent(base)}`;
}

/** Plain-English unit for a share price on the chart. */
function priceUnit(symbol: string, currency: string | null | undefined): string {
  const c =
    currency ??
    (symbol.endsWith(".L") ? "GBp" : /-GBP$/i.test(symbol) ? "GBP" : /-EUR$/i.test(symbol) ? "EUR" : "USD");
  if (c === "GBp" || c === "GBX") return "pence";
  if (c === "GBP") return "pounds";
  if (c === "USD") return "US dollars";
  if (c === "EUR") return "euros";
  return c;
}

type Line = { key: string; owner: OwnerTag; account: string };

/** Alerts from the last 18 hours for this symbol — "today" for a phone tap. */
function useRecentAlert(symbol: string): FiredAlert | null {
  const { isDemo } = useAppMode();
  const [alert, setAlert] = useState<FiredAlert | null>(null);
  useEffect(() => {
    if (isDemo || !import.meta.env.PROD) return;
    let cancelled = false;
    void fetchFiredAlerts()
      .then(({ items }) => {
        if (cancelled) return;
        const since = Date.now() - 18 * 3600_000;
        const hit = items.find(
          (a) =>
            a.symbol.toUpperCase() === symbol.toUpperCase() &&
            new Date(a.fired_at).getTime() >= since,
        );
        setAlert(hit ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [symbol, isDemo]);
  return alert;
}

export function HoldingSummaryCard({
  symbol,
  price,
  bars,
  currency,
  lines,
  marketValue,
  cost,
  crypto = false,
  hideVerdict = false,
}: {
  symbol: string;
  /** Latest GBP price from the book (refresh prices), when known. */
  price: number | null;
  bars: DailyBar[] | null;
  /** Listing currency of the price history (USD, GBp…), when known. */
  currency?: string | null;
  lines: Line[];
  marketValue: number;
  cost: number;
  /** A coin from the Crypto page: dealt there, not at HL. */
  crypto?: boolean;
  /** Simpler layout: the answer card gives the one verdict, so this one is left out. */
  hideVerdict?: boolean;
}) {
  const alert = useRecentAlert(symbol);
  const read = useMemo(() => (bars && bars.length ? longCandleRead(finishedBars(symbol, bars)) : null), [bars, symbol]);
  // A simple one-year close line (not candlesticks) so the verdict has a picture.
  const yearLine = useMemo(
    () => (bars ?? []).slice(-252).map((b) => ({ date: b[0], value: b[4] })),
    [bars],
  );
  const last = bars && bars.length > 0 ? bars[bars.length - 1] : null;
  const prev = bars && bars.length > 1 ? bars[bars.length - 2] : null;
  const dayMove = last && prev && prev[4] > 0 ? (last[4] / prev[4] - 1) * 100 : null;
  const gain = marketValue > 0 && cost > 0 ? marketValue - cost : null;
  const gainPct = gain != null && cost > 0 ? (gain / cost) * 100 : null;

  return (
    <div className="space-y-3">
      {alert ? (
        <Link
          to="/markets/alerts"
          className={cn(
            "block rounded-[var(--radius-card)] border px-3.5 py-3 text-sm",
            alert.kind === "move-down"
              ? "border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)]"
              : alert.kind === "move-up"
                ? "border-[var(--color-positive)]/25 bg-[var(--color-positive-soft)]"
                : "border-[var(--color-line-strong)] bg-[var(--color-surface)]",
          )}
        >
          <span className="block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-muted)]">
            Alert ·{" "}
            {new Date(alert.fired_at).toLocaleTimeString("en-GB", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <span className="mt-0.5 block font-medium text-[var(--color-ink)]">
            {alert.message}
          </span>
        </Link>
      ) : null}

      <Card>
        {read && !hideVerdict ? (
          // The verdict first, in one sentence — the chips and facts below explain it.
          <div className="mb-3 border-b border-[var(--color-line)] pb-3">
            <span
              className={cn(
                "inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold",
                read.stance === "broken"
                  ? "bg-[var(--color-negative-soft)] text-[var(--color-negative)]"
                  : read.stance === "stretched"
                    ? "bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
                    : "bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]",
              )}
            >
              {read.label}
            </span>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink)]">{read.sentence}</p>
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--color-muted)]">
              {price != null || !last ? "Price" : "Last close"}
            </p>
            <p className="mt-0.5 text-[length:var(--text-metric-quiet)] font-semibold tabular leading-tight">
              {price != null ? (
                <Money value={price} />
              ) : last ? (
                last[4].toFixed(2)
              ) : (
                "—"
              )}
            </p>
          </div>
          {dayMove != null && last ? (
            <div className="shrink-0 text-right">
              <span
                className={cn(
                  "inline-block rounded-full px-2.5 py-1 text-sm font-semibold tabular",
                  dayMove < 0
                    ? "bg-[var(--color-negative-soft)] text-[var(--color-negative)]"
                    : "bg-[var(--color-positive-soft)] text-[var(--color-positive)]",
                )}
              >
                {dayMove < 0 ? "▼" : "▲"} {pct(dayMove)}
              </span>
              {/* The daily history updates overnight, so name the day it covers. */}
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                on {formatDateShort(last[0])}
              </p>
            </div>
          ) : null}
        </div>

        {yearLine.length > 20 ? (
          <div className="mt-3">
            <p className="mb-1 text-xs font-medium text-[var(--color-muted)]">
              Last 12 months · {priceUnit(symbol, currency)}
            </p>
            {/* Share prices are in the listing currency (US dollars, pence), not pounds. */}
            <EquityCurveChart
              series={[{ id: "price", label: "Close", color: "", points: yearLine }]}
              formatValue={(v) => v.toFixed(2)}
              formatTick={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0))}
            />
          </div>
        ) : null}

        {marketValue > 0 ? (
          <div className="mt-3 border-t border-[var(--color-line)] pt-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm text-[var(--color-muted)]">You hold</p>
              <p className="text-base font-semibold tabular">{gbp(marketValue, 0)}</p>
            </div>
            {gain != null ? (
              <div className="mt-0.5 flex items-baseline justify-between gap-3">
                <p className="text-sm text-[var(--color-muted)]">Gain since bought</p>
                <p
                  className={cn(
                    "text-sm font-medium tabular",
                    gain < 0 ? "text-[var(--color-negative)]" : "text-[var(--color-positive)]",
                  )}
                >
                  {gain > 0 ? "+" : ""}
                  {gbp(gain, 0)}
                  {gainPct != null ? ` · ${pct(gainPct)}` : ""}
                </p>
              </div>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {lines.map((l) => (
                <span key={l.key} className="inline-flex items-center gap-1">
                  <OwnerChip owner={l.owner} />
                  <AccountChip account={l.account} />
                </span>
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-[var(--color-muted)]">
            Not in the book.
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {crypto ? (
            <Link
              to="/crypto"
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 text-sm font-medium shadow-[var(--shadow-sm)] sm:flex-none"
            >
              Open Crypto
            </Link>
          ) : (
          /* Straight to the dealing site: HL search takes the ticker without
              the exchange suffix (TSLA, VWRL). Opens outside the app. */
          <a
            href={hlSearchUrl(symbol)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 text-sm font-medium shadow-[var(--shadow-sm)] sm:flex-none"
          >
            Find on HL ↗
          </a>
          )}
        </div>
      </Card>
    </div>
  );
}
