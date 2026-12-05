/**
 * Portfolio row renderers: stacked cards on phones, sortable table on md+.
 * Presentation only — expansion / adjust state lives on the page.
 */

import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { HoldingLotsTable } from "@/features/markets/components/PadLotsPanel";
import { ProcessLinksChips } from "@/features/markets/components/ProcessLinksChips";
import { TapeStatChips } from "@/features/markets/components/TapeStatChips";
import type { HoldingDisplayRow } from "@/features/markets/lib/groupByTicker";
import type { HoldingOverride } from "@/features/markets/lib/holdingOverrides";
import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import type { TapeStats } from "@investment-tracker/engine";
import { AccountChip, OwnerChip } from "@/shared/OwnerChip";
import { SortTh } from "@/shared/SortTh";
import { Button, Card, Chip, Money } from "@/shared/ui";
import { cn, gbp, pct, qty } from "@/shared/format";
import type { SortDir } from "@/shared/useSortable";

export type PortfolioRow = HoldingDisplayRow & {
  padRestrictedLots: number;
  padRestrictedQty: number;
  purchaseCount: number;
  gbpPrice: number | null;
  /** Ungrouped only — for PAD lot expansion */
  sourceHolding?: TaggedHolding;
  /** Yahoo symbol when known — opens Holding */
  yahooSymbol?: string;
  /** Saved quantity or cost no longer matches the import. */
  needsReview?: boolean;
};

export type AdjustSurface = "mobile" | "desktop";

type RowsProps = {
  /** Simpler layout: value, gain, weight and the 30-day chip only; trends live on the holding page. */
  lean?: boolean;
  rows: PortfolioRow[];
  totalValue: number;
  groupTicker: boolean;
  expanded: string | null;
  setExpanded: (key: string | null) => void;
  adjustKey: string | null;
  setAdjustKey: (key: string | null) => void;
  getHoldingOverride: (key: string) => HoldingOverride | undefined;
  renderAdjustForm: (row: PortfolioRow, surface: AdjustSurface) => ReactNode;
  tapeBySymbol?: Record<string, TapeStats | null | undefined>;
};

function weightOf(row: PortfolioRow, totalValue: number): number {
  return totalValue > 0
    ? ((row.marketValue ?? row.heldCost) / totalValue) * 100
    : 0;
}

/** Whole-pound P&L figure, coloured by sign — the dense-row sibling of `Money`. */
function SignedGbp({ value, className }: { value: number; className?: string }) {
  const tone =
    value > 0
      ? "text-[var(--color-positive)]"
      : value < 0
        ? "text-[var(--color-negative)]"
        : "text-[var(--color-ink)]";
  return (
    <span className={cn("tabular", tone, className)}>
      {value > 0 ? "+" : ""}
      {gbp(value, 0)}
    </span>
  );
}

/** One plain-English trend note, only when it is worth a glance on a phone. */
function trendNote(tape: TapeStats | null | undefined): string | null {
  const below = tape?.range?.pctBelowHigh;
  if (below == null) return null;
  if (below < 1) return "At its year high";
  if (below >= 10) return `${below.toFixed(0)}% below its year high`;
  return null;
}

/**
 * Phone card: name and value, who holds it and the gain, then one note only
 * when something needs a glance. Tapping the card opens the holding (trend
 * signals, decide, facts live there). Purchases and Adjust sit behind the
 * row at the bottom so they do not crowd every card.
 */
export function PortfolioMobileCards({
  rows,
  totalValue,
  groupTicker,
  expanded,
  setExpanded,
  adjustKey,
  setAdjustKey,
  getHoldingOverride,
  renderAdjustForm,
  tapeBySymbol,
  lean = false,
}: RowsProps) {
  return (
    <div className="space-y-2 md:hidden">
      {rows.map((h) => {
        const key = h.key;
        const weight = weightOf(h, totalValue);
        const canOpen = !groupTicker && !!h.sourceHolding;
        const open = canOpen && expanded === key;
        const adjusted = !!getHoldingOverride(key);
        const holdingHref = h.yahooSymbol
          ? `/markets/holding/${encodeURIComponent(h.yahooSymbol)}`
          : null;
        const tape = h.yahooSymbol ? tapeBySymbol?.[h.yahooSymbol] : undefined;
        const note = lean ? null : trendNote(tape);
        const recent = h.padRestrictedLots > 0;
        // No price: say so, and the card opens the holding page where Adjust sits.
        const noPrice = lean && h.marketValue == null && !!holdingHref;
        const summary = (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-[15px] font-semibold leading-snug">
                {h.stock}
              </p>
              <p className="shrink-0 text-[15px] font-semibold tabular leading-snug">
                {h.marketValue != null ? gbp(h.marketValue, 0) : "—"}
              </p>
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-3 text-[13px]">
              <p className="min-w-0 truncate text-[var(--color-muted)]">
                {h.owners.slice(0, 2).join(" & ")} · {h.accounts.slice(0, 3).join(" + ")}
              </p>
              {h.unrealised != null ? (
                <p className="shrink-0 tabular">
                  <SignedGbp value={h.unrealised} className="font-medium" />
                  {h.heldCost ? (
                    <span className="ml-1 text-[var(--color-muted)]">
                      {pct((h.unrealised / h.heldCost) * 100)}
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
            {recent || adjusted || note || noPrice ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {recent ? (
                  <Chip tone="warn">
                    Bought in the last 30 days
                  </Chip>
                ) : null}
                {noPrice ? <Chip tone="warn">No price · tap to fix</Chip> : null}
                {h.needsReview ? (
                  <Chip tone="warn">Review adjustment</Chip>
                ) : adjusted ? (
                  <Chip tone="accent">Adjusted</Chip>
                ) : null}
                {note ? (
                  <span className="text-xs text-[var(--color-muted)]">{note}</span>
                ) : null}
              </div>
            ) : null}
            <p className="mt-1 text-xs tabular text-[var(--color-muted)]">
              {lean ? `${qty(h.heldQty)} shares · ` : ""}{weight.toFixed(1)}% of the book{lean ? "" : ` · cost ${gbp(h.heldCost, 0)}`}
            </p>
          </>
        );
        return (
          <Card key={key} padding={false} className="overflow-hidden">
            {holdingHref ? (
              <Link
                to={holdingHref}
                className="block px-3.5 py-3 active:bg-[var(--color-surface-muted)]"
              >
                {summary}
              </Link>
            ) : (
              <div className="px-3.5 py-3">{summary}</div>
            )}
            {canOpen ? (
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between border-t border-[var(--color-line)] px-3.5 text-xs font-medium text-[var(--color-ink-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]/35"
                aria-expanded={open}
                onClick={() => setExpanded(open ? null : key)}
              >
                <span>
                  {h.purchaseCount} {h.purchaseCount === 1 ? "purchase" : "purchases"} ·{" "}
                  {qty(h.heldQty)} shares
                </span>
                {/* Same disclosure mark as every folded section: a chevron that turns. */}
                <span
                  aria-hidden
                  className={cn(
                    "text-[var(--color-muted)] transition-transform",
                    open && "rotate-90",
                  )}
                >
                  ›
                </span>
              </button>
            ) : null}
            {open && h.sourceHolding ? (
              <div className="border-t border-[var(--color-line)] px-3.5 py-3">
                <div className="mb-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-expanded={adjustKey === key}
                    onClick={() => setAdjustKey(adjustKey === key ? null : key)}
                  >
                    Adjust ticker, quantity or price
                  </Button>
                </div>
                {adjustKey === key ? (
                  <div className="mb-3">{renderAdjustForm(h, "mobile")}</div>
                ) : null}
                <HoldingLotsTable holding={h.sourceHolding} />
              </div>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

/** Columns the simpler layout keeps. */
const LEAN_COLS = new Set<string>(["heldQty", "padRestrictedLots", "marketValue", "unrealised"]);

const NUM_COLS: Array<{
  label: string;
  colKey: keyof PortfolioRow;
  className?: string;
}> = [
  { label: "Quantity", colKey: "heldQty", className: "col-num" },
  { label: "Purchases", colKey: "purchaseCount", className: "col-num" },
  { label: "Last 30 days", colKey: "padRestrictedLots" },
  { label: "Price", colKey: "gbpPrice", className: "col-num" },
  { label: "Value", colKey: "marketValue", className: "col-num" },
  { label: "Cost", colKey: "heldCost", className: "col-num" },
  { label: "Unrealised", colKey: "unrealised", className: "col-num-wide" },
];

export function PortfolioDesktopTable({
  rows,
  totalValue,
  groupTicker,
  expanded,
  setExpanded,
  adjustKey,
  setAdjustKey,
  getHoldingOverride,
  renderAdjustForm,
  tapeBySymbol,
  sortKey,
  sortDir,
  onSort,
  lean = false,
}: RowsProps & {
  sortKey: string;
  sortDir: SortDir;
  onSort: (key: string) => void;
}) {
  const sortProps = { sortKey, sortDir, onSort };
  return (
    <Card padding={false} className="hidden w-full min-w-0 md:block">
      <div className="data-table-wrap overflow-x-auto">
        <table className={cn("data-table text-left text-sm", lean && "min-w-0")}>
          <thead className="bg-[var(--color-canvas)] text-xs">
            <tr>
              <SortTh label="Owner" colKey="owner" {...sortProps} className="pl-3" />
              <SortTh label="Holding" colKey="stock" {...sortProps} className="col-name" />
              {lean ? null : <SortTh label="Ticker" colKey="ticker" {...sortProps} className="col-ticker" />}
              <SortTh label="Account" colKey="account" {...sortProps} />
              {NUM_COLS.filter((c) => !lean || LEAN_COLS.has(c.colKey)).map((c) => (
                <SortTh
                  key={c.colKey}
                  label={lean && c.colKey === "unrealised" ? "Gain" : lean && c.colKey === "heldQty" ? "Shares" : c.label}
                  colKey={c.colKey}
                  {...sortProps}
                  align="right"
                  className={c.className}
                />
              ))}
              <th
                scope="col"
                className="col-num px-2 py-2.5 pr-3 text-right font-medium text-[var(--color-muted)] lg:px-3"
              >
                Weight %
              </th>
              {!groupTicker ? (
                <th
                  scope="col"
                  className="px-2 py-2.5 pr-3 text-right font-medium text-[var(--color-muted)] lg:pr-4"
                >
                  Adjust
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => {
              const key = h.key;
              const weight = weightOf(h, totalValue);
              const open = expanded === key && !!h.sourceHolding;
              return (
                <Fragment key={key}>
                  <tr
                    className={cn(
                      "border-t border-[var(--color-line)] transition-colors hover:bg-[var(--color-surface-muted)]",
                      !groupTicker && "cursor-pointer",
                    )}
                    onClick={() => {
                      if (groupTicker || !h.sourceHolding) return;
                      setExpanded(open ? null : key);
                    }}
                  >
                    <td className="px-2 py-2.5 pl-3">
                      <div className="flex flex-wrap gap-1">
                        {h.owners.slice(0, 2).map((o) => (
                          <OwnerChip key={o} owner={o} />
                        ))}
                      </div>
                    </td>
                    <td className="col-name px-2 py-2.5 font-medium" title={h.stockName}>
                      {!groupTicker ? (
                        <span className="mr-0.5 text-[var(--color-muted)]" aria-hidden>
                          {open ? "▾" : "▸"}
                        </span>
                      ) : null}
                      {h.yahooSymbol ? (
                        <Link
                          to={`/markets/holding/${encodeURIComponent(h.yahooSymbol)}`}
                          className="hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {h.stock}
                        </Link>
                      ) : (
                        h.stock
                      )}
                      {h.needsReview ? (
                        <Chip tone="warn" className="ml-1.5 align-middle">
                          Review adjustment
                        </Chip>
                      ) : null}
                      {lean ? null : (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <TapeStatChips
                          stats={
                            h.yahooSymbol
                              ? tapeBySymbol?.[h.yahooSymbol]
                              : undefined
                          }
                          dense
                        />
                        <ProcessLinksChips
                          stock={h.stock}
                          ticker={h.yahooSymbol ?? h.ticker}
                        />
                        {!groupTicker && getHoldingOverride(key) && !h.needsReview ? (
                          <Chip tone="accent">Adjusted</Chip>
                        ) : null}
                      </div>
                      )}
                    </td>
                    {lean ? null : (
                    <td
                      className="col-ticker px-2 py-2.5 tabular text-[var(--color-muted)]"
                      title={h.ticker}
                    >
                      {h.ticker && h.ticker !== h.stock ? h.ticker : "—"}
                    </td>
                    )}
                    <td className="px-2 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {h.accounts.slice(0, 3).map((a) => (
                          <AccountChip key={a} account={a} />
                        ))}
                      </div>
                    </td>
                    <td className="col-num px-2 py-2.5 text-right tabular">
                      {qty(h.heldQty)}
                    </td>
                    {lean ? null : (
                    <td className="col-num px-2 py-2.5 text-right tabular">
                      {h.purchaseCount}
                    </td>
                    )}
                    <td className="px-2 py-2.5 text-right">
                      {h.padRestrictedLots > 0 ? (
                        <Chip tone="warn">
                          {h.padRestrictedLots} lot
                          {h.padRestrictedLots === 1 ? "" : "s"}
                        </Chip>
                      ) : lean ? null : (
                        <Chip tone="neutral">Past 30 days</Chip>
                      )}
                    </td>
                    {lean ? null : (
                    <td className="col-num px-2 py-2.5 text-right tabular text-[var(--color-muted)]">
                      {h.gbpPrice != null ? gbp(h.gbpPrice, 2) : "—"}
                    </td>
                    )}
                    <td className="col-num px-2 py-2.5 text-right tabular font-medium">
                      {h.marketValue != null ? gbp(h.marketValue, 0) : "—"}
                    </td>
                    {lean ? null : (
                    <td className="col-num px-2 py-2.5 text-right tabular text-[var(--color-muted)]">
                      {gbp(h.heldCost, 0)}
                    </td>
                    )}
                    <td className="col-num-wide px-2 py-2.5 text-right">
                      {h.unrealised != null ? (
                        lean ? (
                          <SignedGbp value={h.unrealised} className="font-medium" />
                        ) : (
                          <Money value={h.unrealised} size="sm" signed />
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="col-num px-2 py-2.5 pr-3 text-right tabular text-[var(--color-muted)] lg:px-3">
                      {weight.toFixed(1)}
                    </td>
                    {!groupTicker ? (
                      <td className="px-2 py-1.5 pr-3 text-right lg:pr-4">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={adjustKey === key}
                          aria-label={`Adjust ${h.stock}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setAdjustKey(adjustKey === key ? null : key);
                            setExpanded(key);
                          }}
                        >
                          Adjust
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                  {adjustKey === key && h.sourceHolding ? (
                    <tr className="bg-[var(--color-wash-accent)]">
                      <td colSpan={13} className="cell-wrap px-3 py-4">
                        {renderAdjustForm(h, "desktop")}
                      </td>
                    </tr>
                  ) : null}
                  {open && h.sourceHolding ? (
                    <tr className="bg-[var(--color-surface-muted)]/50">
                      <td colSpan={13} className="cell-wrap px-3 py-4">
                        <HoldingLotsTable holding={h.sourceHolding} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
