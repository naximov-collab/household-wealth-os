import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { pricesFreshness } from "@/shared/priceStampCopy";
import { tapeStats, type TapeStats } from "@investment-tracker/engine";
import { HoldingAdjustForm } from "@/features/markets/components/HoldingAdjustForm";
import {
  PortfolioDesktopTable,
  PortfolioMobileCards,
  type AdjustSurface,
  type PortfolioRow,
} from "@/features/markets/components/PortfolioHoldingsTable";
import { groupHoldingRowsByTicker } from "@/features/markets/lib/groupByTicker";
import {
  displayStockName,
  resolveHoldingTickerMeta,
  sizeAdjustmentReviews,
} from "@/features/markets/lib/holdingOverrides";
import { holdingPad } from "@/features/markets/lib/padUi";
import { loadTapeBatch } from "@/features/markets/lib/tapeStore";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { OwnerFilterBar } from "@/shared/OwnerFilterBar";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  FilterBar,
  FilterPill,
  InfoTip,
  Money,
  PageHeader,
} from "@/shared/ui";
import { PageLoader } from "@/shared/motion";
import { useSortable } from "@/shared/useSortable";

type AcctFilter = "ALL" | "ISA" | "SIPP";

/**
 * Every holding, by owner and account. `embedded` renders only the list (no
 * header, tabs, total or owner pills) for the simpler Investments page, and
 * starts on "By company".
 */
export function PortfolioPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { isDemo } = useAppMode();
  const {
    snapshot,
    loading,
    pricing,
    openHoldings,
    marketValueOf,
    gbpPriceOf,
    refreshPrices,
    pricesAsOf,
    ownerFilter,
    setOwnerFilter,
    holdingOverrides,
    saveHoldingOverride,
    clearHoldingOverride,
    getHoldingOverride,
  } = usePortfolio();
  const { showToast } = useToast();
  const { refreshCryptoPrices, cryptoPositions, cryptoPricing } = useWealth();
  const [acctFilter, setAcctFilter] = useState<AcctFilter>("ALL");
  const [groupTicker, setGroupTicker] = useState(embedded);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [adjustKey, setAdjustKey] = useState<string | null>(null);

  async function onRefreshPrices() {
    const result = await refreshPrices();
    let cryptoDetail = "";
    if (cryptoPositions.length > 0) {
      const cr = await refreshCryptoPrices();
      cryptoDetail =
        cr.priced > 0
          ? ` Crypto: ${cr.priced} priced.`
          : cr.total > 0
            ? ` Crypto: ${cr.title}.`
            : "";
    }
    showToast({
      title: result.title,
      detail: `${result.detail}${cryptoDetail}`,
      tone: result.ok
        ? result.errors.length > 0
          ? "warn"
          : "success"
        : "error",
      durationMs: result.ok ? 4500 : 7000,
    });
  }

  const reviews = useMemo(
    () => sizeAdjustmentReviews(snapshot?.holdings ?? [], holdingOverrides),
    [snapshot, holdingOverrides],
  );
  const reviewKeys = useMemo(
    () => new Set(reviews.map((r) => r.key)),
    [reviews],
  );

  const lineRows = useMemo(() => {
    let list = openHoldings;
    if (acctFilter !== "ALL") {
      list = list.filter((h) => h.account === acctFilter);
    }
    return list.map((h) => {
      const key = `${h.owner}|${h.account}|${h.stock}`;
      const ovr = getHoldingOverride(key);
      const mv = marketValueOf(h.owner, h.account, h.stock);
      const pad = holdingPad(h);
      const meta = resolveHoldingTickerMeta(h.stock, ovr);
      const ticker = meta?.ticker ?? ovr?.yahooTicker ?? h.stock;
      const label = displayStockName(h.stock, ovr);
      return {
        key,
        owner: h.owner,
        owners: [h.owner],
        account: String(h.account),
        accounts: [String(h.account)],
        stock: label,
        stockName: h.stock,
        ticker,
        heldCost: h.heldCost,
        heldQty: h.heldQty,
        marketValue: mv ?? null,
        unrealised: mv != null ? mv - h.heldCost : null,
        realizedPnl: h.realizedPnl,
        padRestrictedLots: pad.restrictedLotCount,
        padRestrictedQty: pad.restrictedQty,
        purchaseCount: h.openLots?.length ?? 0,
        gbpPrice: gbpPriceOf(h.owner, h.account, h.stock),
        sourceHolding: h,
        yahooSymbol: meta?.ticker ?? ovr?.yahooTicker ?? undefined,
        needsReview: reviewKeys.has(key),
      } satisfies PortfolioRow;
    });
  }, [openHoldings, acctFilter, marketValueOf, gbpPriceOf, getHoldingOverride, reviewKeys]);

  const baseRows = useMemo((): PortfolioRow[] => {
    if (!groupTicker) return lineRows;
    // By ticker: always combine across ISA/SIPP (ignore wrapper filter)
    const allLines = openHoldings.map((h) => {
      const key = `${h.owner}|${h.account}|${h.stock}`;
      const ovr = getHoldingOverride(key);
      const mv = marketValueOf(h.owner, h.account, h.stock);
      const pad = holdingPad(h);
      const meta = resolveHoldingTickerMeta(h.stock, ovr);
      const ticker = meta?.ticker ?? ovr?.yahooTicker ?? h.stock;
      return {
        key,
        owner: h.owner,
        owners: [h.owner],
        account: String(h.account),
        accounts: [String(h.account)],
        stock: displayStockName(h.stock, ovr),
        stockName: h.stock,
        ticker,
        heldCost: h.heldCost,
        heldQty: h.heldQty,
        marketValue: mv ?? null,
        unrealised: mv != null ? mv - h.heldCost : null,
        realizedPnl: h.realizedPnl,
        padRestrictedLots: pad.restrictedLotCount,
        padRestrictedQty: pad.restrictedQty,
        purchaseCount: h.openLots?.length ?? 0,
        gbpPrice: gbpPriceOf(h.owner, h.account, h.stock),
        sourceHolding: h,
        yahooSymbol: meta?.ticker ?? ovr?.yahooTicker ?? undefined,
        needsReview: reviewKeys.has(key),
      } satisfies PortfolioRow;
    });
    const grouped = groupHoldingRowsByTicker(allLines);
    return grouped.map((g) => {
      const members = allLines.filter((l) => {
        const ovr = getHoldingOverride(l.key);
        const k =
          resolveHoldingTickerMeta(l.stockName, ovr)?.ticker ??
          ovr?.yahooTicker ??
          l.stockName;
        return k === g.key || k === g.ticker;
      });
      return {
        ...g,
        padRestrictedLots: members.reduce(
          (s, m) => s + m.padRestrictedLots,
          0,
        ),
        padRestrictedQty: members.reduce((s, m) => s + m.padRestrictedQty, 0),
        purchaseCount: members.reduce((s, m) => s + m.purchaseCount, 0),
        gbpPrice: null,
        sourceHolding: undefined,
        yahooSymbol: g.ticker || members[0]?.yahooSymbol,
        needsReview: members.some((m) => m.needsReview),
      };
    });
  }, [
    groupTicker,
    lineRows,
    openHoldings,
    marketValueOf,
    gbpPriceOf,
    getHoldingOverride,
    reviewKeys,
  ]);

  const { sorted, sortKey, sortDir, toggle } = useSortable(
    baseRows,
    "marketValue",
    "desc",
  );

  const [tapeBySymbol, setTapeBySymbol] = useState<
    Record<string, TapeStats | null | undefined>
  >({});

  useEffect(() => {
    const symbols = [
      ...new Set(
        baseRows
          .map((r) => r.yahooSymbol)
          .filter((s): s is string => Boolean(s)),
      ),
    ].slice(0, 40);
    if (symbols.length === 0) return;
    let cancelled = false;
    void loadTapeBatch(symbols, { demo: isDemo }).then((batch) => {
      if (cancelled) return;
      const next: Record<string, TapeStats | null> = {};
      for (const [sym, series] of Object.entries(batch)) {
        next[sym] = series.bars.length ? tapeStats(series.bars) : null;
      }
      setTapeBySymbol(next);
    });
    return () => {
      cancelled = true;
    };
  }, [baseRows, isDemo]);

  const totalValue = sorted.reduce(
    (s, r) => s + (r.marketValue ?? r.heldCost),
    0,
  );

  if (loading) {
    return embedded ? null : <PageLoader label="Loading portfolio" variant="drive" />;
  }

  if (!snapshot) {
    if (embedded) return null;
    return (
      <div>
        <PageHeader
          title="Portfolio"
          subtitle="Every open position, by owner and account, with today’s value."
        />
        <SectionTabs section="wealth" />
        <EmptyState
          title="No holdings yet"
          description="Export your transaction history from Hargreaves Lansdown (Excel or CSV) and import it on Capture to see open positions."
          action={
            <Link to="/capture">
              <Button>Import the export</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const needsReimport = openHoldings.some(
    (h) => h.heldQty > 0 && (!h.openLots || h.openLots.length === 0),
  );

  /** Adjust form per row; toast copy differs slightly between surfaces. */
  function renderAdjustForm(h: PortfolioRow, surface: AdjustSurface) {
    if (!h.sourceHolding) return null;
    const key = h.key;
    const engine = snapshot?.holdings.find(
      (line) => `${line.owner}|${line.account}|${line.stock}` === key,
    );
    return (
      <HoldingAdjustForm
        holding={h.sourceHolding}
        imported={engine ?? h.sourceHolding}
        existing={getHoldingOverride(key)}
        onSave={(o) => {
          saveHoldingOverride(o);
          showToast({
            title: "Holding adjusted",
            detail:
              surface === "mobile"
                ? "Refresh prices to apply the new ticker or price."
                : "Prices refreshed with your adjustments.",
            tone: "success",
          });
          void refreshPrices();
        }}
        onClear={() => {
          clearHoldingOverride(key);
          if (surface === "mobile") {
            showToast({
              title: "Adjustment removed",
              detail: h.stockName,
              tone: "success",
            });
          }
          void refreshPrices();
        }}
        onCancel={() => setAdjustKey(null)}
      />
    );
  }

  const rowProps = {
    lean: embedded,
    rows: sorted,
    totalValue,
    groupTicker,
    expanded,
    setExpanded,
    adjustKey,
    setAdjustKey,
    getHoldingOverride,
    renderAdjustForm,
    tapeBySymbol,
  };

  const freshness = pricesFreshness(pricesAsOf);

  return (
    <div>
      {embedded ? null : (
      <>
      <PageHeader
        title="Portfolio"
        subtitle="Every holding, by owner and account. Tap one for its chart and decision tools."
        meta={
          <Chip tone={freshness.stale ? "warn" : "neutral"}>{freshness.text}</Chip>
        }
        actions={
          <Button
            size="sm"
            onClick={() => void onRefreshPrices()}
            disabled={pricing || cryptoPricing}
          >
            {pricing || cryptoPricing ? "Updating…" : "Refresh prices"}
          </Button>
        }
      />
      <SectionTabs section="wealth" />

      <div className="mb-[var(--space-section)]">
        <p className="text-[length:var(--text-label)] font-bold uppercase tracking-[0.06em] text-[var(--color-muted)]">
          Open book
        </p>
        <div className="mt-1">
          <Money value={totalValue} size="hero" />
        </div>
      </div>

      <OwnerFilterBar
        value={ownerFilter}
        onChange={setOwnerFilter}
        sources={snapshot.sources}
      />
      </>
      )}

      {needsReimport ? (
        <Card className="mb-4 border-[var(--color-warn)]/25 bg-[var(--color-wash-warn)] shadow-none">
          <p className="text-sm text-[var(--color-ink)]">
            Some holdings have no purchase dates, so their 30-day clocks are
            missing.{" "}
            <Link to="/capture" className="font-semibold underline">
              Re-import each person’s Hargreaves Lansdown export
            </Link>{" "}
            to rebuild them.
          </p>
        </Card>
      ) : null}

      {/* One row instead of a wrapper filter plus a separate account/ticker
          toggle: "By company" combines ISA and SIPP lines of the same name. */}
      <div className="mb-3 sm:mb-4" role="group" aria-label="Accounts">
        <FilterBar>
          {(["ALL", "ISA", "SIPP"] as AcctFilter[]).map((f) => (
            <FilterPill
              key={f}
              active={acctFilter === f && !groupTicker}
              onClick={() => {
                setGroupTicker(false);
                setAcctFilter(f);
              }}
            >
              {f === "ALL" ? "All" : f}
            </FilterPill>
          ))}
          <FilterPill
            active={groupTicker}
            onClick={() => {
              setGroupTicker(true);
              setExpanded(null);
              setAcctFilter("ALL");
            }}
          >
            By company
          </FilterPill>
        </FilterBar>
      </div>
      <p className={embedded ? "hidden" : "mb-3 hidden text-xs text-[var(--color-muted)] md:block"}>
        {groupTicker ? (
          <>Same company combined across ISA and SIPP.</>
        ) : (
          <>
            Each purchase has a 30-day clock <InfoTip term="pad" />. Open a
            holding’s purchases to see days to go, or to fix a wrong ticker,
            quantity, or price.
          </>
        )}
      </p>

      <PortfolioMobileCards {...rowProps} />

      {holdingOverrides.overrides.length > 0 ? (
        <p className="mb-3 hidden text-xs text-[var(--color-muted)] md:block">
          {holdingOverrides.overrides.length} manual adjustment
          {holdingOverrides.overrides.length === 1 ? "" : "s"} active · use{" "}
          <strong>Adjust</strong> on a row, or clear them all in Settings.
        </p>
      ) : null}
      {reviews.length > 0 ? (
        <div className="mb-3 space-y-1.5 text-xs text-[var(--color-ink-secondary)]">
          {reviews.map((r) => (
            <p key={r.key} className="flex flex-wrap items-center gap-1.5">
              <Chip tone="warn">Review adjustment</Chip>
              <span>
                {r.stock} ({r.account}) — the imported holding changed, so the old
                quantity is not being used.
              </span>
              <button
                type="button"
                className="font-semibold text-[var(--color-ink)] underline"
                onClick={() => {
                  clearHoldingOverride(r.key);
                  showToast({
                    title: "Adjustment removed",
                    detail: r.stock,
                    tone: "success",
                  });
                }}
              >
                Clear
              </button>
            </p>
          ))}
        </div>
      ) : null}

      <PortfolioDesktopTable
        {...rowProps}
        sortKey={sortKey}
        sortDir={sortDir}
        onSort={toggle}
      />
    </div>
  );
}
