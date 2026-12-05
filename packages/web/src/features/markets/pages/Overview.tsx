/**
 * Investments (Wealth › Investments): what the household holds and what it is
 * worth, with the holdings list inside. Returns live on Performance.
 */
import { SectionTabs } from "@/shell/SectionTabs";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { InvestmentsSimple } from "@/features/markets/components/InvestmentsSimple";
import { groupHoldingRowsByTicker, type HoldingDisplayRow } from "@/features/markets/lib/groupByTicker";
import { holdingKey } from "@/features/markets/lib/portfolioTypes";
import { resolveHoldingTickerMeta } from "@/features/markets/lib/holdingOverrides";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { Button, Chip, EmptyState, IconTile, PageHeader } from "@/shared/ui";
import { PageLoader } from "@/shared/motion";
import { formatDateTimeShort } from "@/shared/format";
import { IconUpload } from "@/shared/icons";

export function OverviewPage() {
  const {
    snapshot,
    loading,
    pricing,
    openHoldings,
    totalMarketValue,
    totalUnrealised,
    pricesAsOf,
    refreshPrices,
    marketValueOf,
    ownerFilter,
    setOwnerFilter,
    getHoldingOverride,
  } = usePortfolio();
  const { refreshCryptoPrices, cryptoPositions, cryptoPricing } = useWealth();
  const { showToast } = useToast();

  const baseRows = useMemo<HoldingDisplayRow[]>(
    () =>
      openHoldings.map((h) => {
        const mv = marketValueOf(h.owner, h.account, h.stock);
        const meta = resolveHoldingTickerMeta(
          h.stock,
          getHoldingOverride(holdingKey(h.owner, h.account, h.stock)),
        );
        const ticker = meta?.ticker ?? h.stock;
        return {
          key: holdingKey(h.owner, h.account, h.stock),
          owner: h.owner,
          owners: [h.owner],
          account: String(h.account),
          accounts: [String(h.account)],
          stock: h.stock,
          stockName: h.stock,
          ticker,
          heldCost: h.heldCost,
          marketValue: mv ?? null,
          unrealised: mv != null ? mv - h.heldCost : null,
          realizedPnl: h.realizedPnl,
          heldQty: h.heldQty,
        };
      }),
    [openHoldings, marketValueOf, getHoldingOverride],
  );

  async function onRefreshPrices() {
    const result = await refreshPrices();
    let cryptoDetail = "";
    if (cryptoPositions.length > 0) {
      const cr = await refreshCryptoPrices();
      cryptoDetail = cr.priced > 0
        ? ` Crypto: ${cr.priced} priced.`
        : cr.total > 0
          ? ` Crypto: ${cr.title}.`
          : "";
      if (!cr.ok && result.ok) {
        showToast({
          title: result.title,
          detail: `${result.detail}${cryptoDetail}`,
          tone: "warn",
          durationMs: 6000,
        });
        return;
      }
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

  if (loading) {
    return <PageLoader label="Loading markets" variant="drive" />;
  }

  if (!snapshot) {
    return (
      <div>
        <PageHeader title="Investments" subtitle="What the household has invested, at a glance." />
        <SectionTabs section="wealth" />
        <EmptyState
          icon={
            <IconTile tone="info" className="h-10 w-10">
              <IconUpload size={18} />
            </IconTile>
          }
          title="No holdings yet"
          description="Export each person’s ISA and SIPP history from Hargreaves Lansdown, then import it on Capture tagged Alex or Sam. Holdings merge into one view and count in net worth."
          action={
            <Link to="/capture">
              <Button>Import the export</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const openCost = openHoldings.reduce((s, h) => s + h.heldCost, 0);
  const heroValue = totalMarketValue ?? openCost;
  const unrealised = totalUnrealised;
  const unrealisedPct =
    unrealised != null && openCost ? (unrealised / openCost) * 100 : null;

  const byOwner = (owner: string) =>
    openHoldings
      .filter((h) => h.owner === owner)
      .reduce((s, h) => {
        const mv = marketValueOf(h.owner, h.account, h.stock);
        return s + (mv ?? h.heldCost);
      }, 0);

  const refreshButton = (
    <Button
      variant="secondary"
      size="sm"
      onClick={() => void onRefreshPrices()}
      disabled={pricing || cryptoPricing}
    >
      {pricing || cryptoPricing ? "Updating prices…" : "Refresh prices"}
    </Button>
  );
  const ownersLoaded = snapshot.sources?.map((s) => s.owner) ?? [];
  const importChip = (
    <Chip>
      Last import {formatDateTimeShort(snapshot.importedAt)}
      {ownersLoaded.length ? ` · ${ownersLoaded.join(" & ")}` : ""}
    </Chip>
  );

  return (
      <InvestmentsSimple
        snapshot={snapshot}
        rows={baseRows}
        companies={groupHoldingRowsByTicker(baseRows).length}
        heroValue={heroValue}
        unrealised={unrealised}
        unrealisedPct={unrealisedPct}
        pricesAsOf={pricesAsOf}
        alexValue={byOwner("Alex")}
        samValue={byOwner("Sam")}
        ownerFilter={ownerFilter}
        setOwnerFilter={setOwnerFilter}
        meta={importChip}
        actions={refreshButton}
      />
  );
}
