/**
 * Per-name Holding page. Phone alerts, Ideas and Investments land here: summary
 * first, then what to do (or, for a share you do not own, where it stands in
 * the Market scan), trend signals, facts and lots.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { tapeStats } from "@investment-tracker/engine";
import { HoldingFactSheetCard } from "@/features/markets/components/HoldingFactSheetCard";
import { HoldingAnswerCard } from "@/features/markets/components/HoldingAnswerCard";
import { HoldingLookthroughCard } from "@/features/markets/components/HoldingLookthroughCard";
import { HoldingLotsAdjust } from "@/features/markets/components/HoldingLotsAdjust";
import { HoldingSummaryCard } from "@/features/markets/components/HoldingSummaryCard";
import { TapeStatChips } from "@/features/markets/components/TapeStatChips";
import { holdingLookthrough } from "@/features/markets/lib/bookLookthrough";
import { loadTapeSeries } from "@/features/markets/lib/tapeStore";
import {
  holdingKey,
  isOpenHolding,
} from "@/features/markets/lib/portfolioTypes";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { cryptoChartSymbol, normalizeAsset } from "@/features/crypto/lib/cryptoPrices";
import { PageHeader } from "@/shared/ui";
import { Card, InfoTip } from "@/shared/ui";

export default function HoldingPage() {
  const { symbol: rawSymbol = "" } = useParams();
  const symbol = decodeURIComponent(rawSymbol).trim();
  const { isDemo } = useAppMode();
  const { openHoldings, getHoldingOverride, marketValueOf, gbpPriceOf, totalMarketValue } =
    usePortfolio();

  const lines = useMemo(
    () =>
      openHoldings.filter((h) => {
        // Same key the holdings list links with: the ticker, else the typed
        // ticker, else the imported name, so an unpriced line still opens here.
        const ovr = getHoldingOverride(holdingKey(h.owner, h.account, h.stock));
        const meta = resolveHoldingTickerMeta(h.stock, ovr);
        const key = meta?.ticker ?? ovr?.yahooTicker ?? h.stock;
        return key.toUpperCase() === symbol.toUpperCase();
      }),
    [openHoldings, getHoldingOverride, symbol],
  );

  // Coins from the Crypto page open here too (BTC → BTC-GBP): same verdict and
  // price line, the position from Crypto, and no share-only cards.
  const { cryptoPositions } = useWealth();
  const coins = useMemo(
    () =>
      cryptoPositions.filter(
        (p) =>
          p.quantity > 0 &&
          !!p.asset?.trim() &&
          cryptoChartSymbol(p.asset).toUpperCase() === symbol.toUpperCase(),
      ),
    [cryptoPositions, symbol],
  );
  const isCrypto = coins.length > 0 || /-(GBP|USD|EUR)$/i.test(symbol);
  const coinValue = coins.reduce(
    (s, p) => s + (p.marketValueGbp ?? (p.priceGbp ?? 0) * p.quantity),
    0,
  );
  const coinCost = coins.reduce((s, p) => s + (p.costGbp || 0), 0);
  const coinQty = coins.reduce((s, p) => s + p.quantity, 0);

  const title =
    lines[0]?.stock ??
    (coins[0] ? coins[0].label?.trim() || normalizeAsset(coins[0].asset) : symbol);
  const [series, setSeries] = useState<Awaited<
    ReturnType<typeof loadTapeSeries>
  > | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadTapeSeries(symbol, { demo: isDemo })
      .then((s) => {
        if (!cancelled) setSeries(s);
      })
      .catch(() => {
        if (!cancelled) setSeries(null);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, isDemo]);

  const stats = useMemo(
    () => (series?.bars?.length ? tapeStats(series.bars) : null),
    [series],
  );

  const totalMv = lines.reduce((s, h) => {
    const mv = marketValueOf(h.owner, h.account, h.stock);
    return s + (mv ?? h.heldCost);
  }, 0);
  const heldQty =
    lines.filter(isOpenHolding).reduce((s, h) => s + h.heldQty, 0) + coinQty;
  // One answer card for a held share; coins keep their own page.
  const held = heldQty > 0 && !isCrypto;
  const price = lines[0]
    ? gbpPriceOf(lines[0].owner, lines[0].account, lines[0].stock)
    : (coins[0]?.priceGbp ?? null);

  // No price for any line: the ticker is wrong or missing. Say so and open Adjust.
  const noPrice =
    !isCrypto &&
    lines.some(isOpenHolding) &&
    lines.every((h) => gbpPriceOf(h.owner, h.account, h.stock) == null);

  const totalCost = lines
    .filter(isOpenHolding)
    .reduce((sum, h) => sum + h.heldCost, 0);

  const bookWeightPct =
    totalMarketValue != null && totalMarketValue > 0 && totalMv > 0
      ? (totalMv / totalMarketValue) * 100
      : null;

  const lookthrough = useMemo(
    () => holdingLookthrough(symbol, totalMv, title),
    [symbol, totalMv, title],
  );

  return (
    <div className="space-y-4">
      <PageHeader title={title} subtitle={symbol} />

      <HoldingSummaryCard
        symbol={symbol}
        price={price}
        bars={series?.bars ?? null}
        currency={series?.currency ?? null}
        lines={lines.filter(isOpenHolding).map((h) => ({
          key: holdingKey(h.owner, h.account, h.stock),
          owner: h.owner,
          account: h.account,
        }))}
        marketValue={lines.length > 0 ? (heldQty > 0 ? totalMv : 0) : coinValue}
        cost={lines.length > 0 ? totalCost : coinCost}
        crypto={isCrypto}
        hideVerdict
      />

      {!isCrypto ? (
        <HoldingAnswerCard symbol={symbol} displayName={title} stats={stats} bookWeightPct={bookWeightPct} held={held} />
      ) : null}

      {stats ? (
        <section aria-label="Trend signals">
          <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-[var(--color-muted)]">
            Trend signals <InfoTip term="tape" />
            {series?.source === "demo" ? " · sample prices" : ""}
          </p>
          <TapeStatChips stats={stats} />
        </section>
      ) : null}

      {/* Company facts (P/E, margins, earnings) do not apply to a coin. */}
      {!isCrypto ? (
        <details className="group rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)]">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold text-[var(--color-ink)]">
            Company facts
          </summary>
          <div className="border-t border-[var(--color-line)] p-2">
            <HoldingFactSheetCard symbol={symbol} demo={isDemo} />
          </div>
        </details>
      ) : null}

      {lookthrough ? (
        <HoldingLookthroughCard lookthrough={lookthrough} />
      ) : null}

      {!isCrypto ? (
      <MaybeFold fold={held && !noPrice} title="Lots and adjust">
      <Card>
        <p className="mb-2 text-sm font-medium">Lots</p>
        {noPrice ? (
          <p className="mb-3 text-sm text-[var(--color-warn)]">
            No price found for this holding, so its value is shown at cost. Set the price ticker
            below to fix it.
          </p>
        ) : null}
        <HoldingLotsAdjust
          key={symbol}
          lines={lines.filter(isOpenHolding)}
          symbol={symbol}
          startOpen={noPrice}
        />
      </Card>
      </MaybeFold>
      ) : null}

      <p className="text-xs text-[var(--color-muted)]">Educational, not advice.</p>
    </div>
  );
}

/** Folds rarely needed detail (lots, for a held share with a price). */
function MaybeFold({ fold, title, children }: { fold: boolean; title: string; children: ReactNode }) {
  if (!fold) return <>{children}</>;
  return (
    <details className="group rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)]">
      <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold text-[var(--color-ink)]">{title}</summary>
      <div className="border-t border-[var(--color-line)] p-2">{children}</div>
    </details>
  );
}
