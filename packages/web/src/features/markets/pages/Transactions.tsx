import { Link } from "react-router-dom";
import { AccountChip, OwnerChip } from "@/shared/OwnerChip";
import { OwnerFilterBar } from "@/shared/OwnerFilterBar";
import { SortTh } from "@/shared/SortTh";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  InfoTip,
  Money,
  PageHeader,
} from "@/shared/ui";
import { PageLoader } from "@/shared/motion";
import { formatDate, gbp, tradeDateRangeFromEventsLog } from "@/shared/format";
import { useSortable } from "@/shared/useSortable";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { ProcessLinksChips } from "@/features/markets/components/ProcessLinksChips";

export function TransactionsPage() {
  const {
    snapshot,
    loading,
    filteredHoldings,
    ownerFilter,
    setOwnerFilter,
  } = usePortfolio();

  const rows = filteredHoldings.map((h) => {
    const { first, last } = tradeDateRangeFromEventsLog(h.eventsLog);
    return {
      owner: h.owner,
      account: h.account,
      stock: h.stock,
      tradeCount: h.tradeCount,
      totalCostIn: h.totalCostIn,
      totalProceeds: h.totalProceeds,
      heldQty: h.heldQty,
      heldCost: h.heldCost,
      realizedPnl: h.realizedPnl,
      flags: h.warnings?.length ?? 0,
      firstTradeDate: first ?? "",
      lastTradeDate: last ?? "",
    };
  });

  const { sorted, sortKey, sortDir, toggle } = useSortable(
    rows,
    "lastTradeDate",
    "desc",
  );

  if (loading) {
    return <PageLoader label="Loading transactions" variant="drive" />;
  }

  if (!snapshot) {
    return (
      <div>
        <PageHeader
          title="Transactions"
          subtitle="Every buy and sell from your Hargreaves Lansdown history, by owner."
        />
        <EmptyState
          title="No transactions yet"
          description="Import a Hargreaves Lansdown transaction export on Capture to see every buy and sell, stock by stock."
          action={
            <Link to="/capture">
              <Button>Import the export</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Transactions"
        subtitle="Every buy and sell from your Hargreaves Lansdown history, by owner."
      />

      <OwnerFilterBar
        value={ownerFilter}
        onChange={setOwnerFilter}
        sources={snapshot.sources}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {snapshot.sources?.map((s) => (
            <Chip key={s.owner}>
              <span className="inline-flex items-center gap-1.5">
                <OwnerChip owner={s.owner} />
                <span className="text-[var(--color-muted)]">{s.sourceFileName}</span>
              </span>
            </Chip>
          ))}
          <Chip tone="accent">
            Realised{" "}
            <Money
              value={
                ownerFilter === "ALL"
                  ? snapshot.summary.totalRealizedPnl
                  : sorted.reduce((s, r) => s + r.realizedPnl, 0)
              }
              size="sm"
              signed
            />
          </Chip>
          <InfoTip term="realised" />
        </div>
      </Card>

      {/* Mobile cards — dense three-line rows, same shell as Portfolio */}
      <div className="space-y-2 md:hidden">
        {sorted.map((h) => {
          const dateRange =
            h.firstTradeDate || h.lastTradeDate
              ? `${formatDate(h.firstTradeDate || null)}${
                  h.firstTradeDate &&
                  h.lastTradeDate &&
                  h.firstTradeDate !== h.lastTradeDate
                    ? ` → ${formatDate(h.lastTradeDate)}`
                    : ""
                }`
              : "No trade dates";
          return (
            <Card
              key={`${h.owner}|${h.account}|${h.stock}`}
              padding={false}
              className="px-3.5 py-2.5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-semibold leading-tight">
                  {h.stock}
                </p>
                <p className="shrink-0 text-sm font-semibold leading-tight">
                  <Money value={h.realizedPnl} size="sm" signed />
                </p>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs">
                <p className="min-w-0 truncate text-[var(--color-muted)]">
                  {h.tradeCount} trade{h.tradeCount === 1 ? "" : "s"}
                  {h.heldQty > 1e-6 ? ` · ${h.heldQty} held` : " · fully sold"}
                  {h.flags > 0 ? " · needs a check" : ""}
                  {" · "}
                  {dateRange}
                </p>
                <p className="shrink-0 whitespace-nowrap tabular text-[var(--color-muted)]">
                  In {gbp(h.totalCostIn, 0)} · Out {gbp(h.totalProceeds, 0)}
                </p>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <OwnerChip owner={h.owner} />
                <AccountChip account={h.account} />
                <ProcessLinksChips stock={h.stock} />
              </div>
            </Card>
          );
        })}
      </div>

      {/* Desktop table */}
      <Card padding={false} className="hidden w-full min-w-0 overflow-hidden md:block">
        <div className="data-table-wrap overflow-x-auto">
          <table className="data-table text-left text-sm">
            <thead className="bg-[var(--color-canvas)] text-xs">
              <tr>
                <SortTh
                  label="Owner"
                  colKey="owner"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  className="pl-3"
                />
                <SortTh
                  label="Account"
                  colKey="account"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortTh
                  label="Stock"
                  colKey="stock"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  className="col-name"
                />
                <SortTh
                  label="First trade"
                  colKey="firstTradeDate"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortTh
                  label="Last trade"
                  colKey="lastTradeDate"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortTh
                  label="Trades"
                  colKey="tradeCount"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  align="right"
                />
                <SortTh
                  label="Bought for"
                  colKey="totalCostIn"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  align="right"
                />
                <SortTh
                  label="Sold for"
                  colKey="totalProceeds"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  align="right"
                />
                <SortTh
                  label="Held"
                  colKey="heldQty"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  align="right"
                />
                <SortTh
                  label="Realised"
                  colKey="realizedPnl"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={toggle}
                  align="right"
                  className="pr-3"
                />
              </tr>
            </thead>
            <tbody>
              {sorted.map((h) => (
                <tr
                  key={`${h.owner}|${h.account}|${h.stock}`}
                  className="border-t border-[var(--color-line)]"
                >
                  <td className="px-2 py-2.5 pl-3">
                    <OwnerChip owner={h.owner} />
                  </td>
                  <td className="px-2 py-2.5">
                    <AccountChip account={h.account} />
                  </td>
                  <td className="col-name px-2 py-2.5 font-medium" title={h.stock}>
                    {h.stock}
                    {h.flags > 0 ? (
                      <Chip tone="warn" className="ml-1.5 align-middle">
                        Check
                      </Chip>
                    ) : null}
                    <div className="mt-1">
                      <ProcessLinksChips stock={h.stock} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-[var(--color-muted)]">
                    {h.firstTradeDate ? formatDate(h.firstTradeDate) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-[var(--color-muted)]">
                    {h.lastTradeDate ? formatDate(h.lastTradeDate) : "—"}
                  </td>
                  <td className="col-num px-2 py-2.5 text-right tabular">
                    {h.tradeCount}
                  </td>
                  <td className="col-num px-2 py-2.5 text-right tabular text-[var(--color-muted)]">
                    {gbp(h.totalCostIn, 0)}
                  </td>
                  <td className="col-num px-2 py-2.5 text-right tabular text-[var(--color-muted)]">
                    {gbp(h.totalProceeds, 0)}
                  </td>
                  <td className="col-num px-2 py-2.5 text-right tabular">
                    {h.heldQty > 1e-6 ? h.heldQty : "—"}
                  </td>
                  <td className="col-num px-2 py-2.5 pr-3 text-right">
                    <Money value={h.realizedPnl} size="sm" signed />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

