import type { StockResult } from "@investment-tracker/engine";
import { OwnerChip } from "@/shared/OwnerChip";
import { Chip } from "@/shared/ui";
import { formatDate, qty } from "@/shared/format";
import {
  formatLotLabel,
  holdingPad,
  portfolioPadSummary,
  todayIso,
} from "@/features/markets/lib/padUi";
import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";

export function PadAttentionCard({ holdings }: { holdings: TaggedHolding[] }) {
  const summary = portfolioPadSummary(holdings);
  if (summary.minDays <= 0) return null;
  const daysLabel = `${summary.minDays}-day`;
  const top = summary.restrictedLines.slice(0, 8);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {summary.restrictedPurchaseCount === 0 ? (
          <Chip tone="neutral">Nothing bought in the last {summary.minDays} days</Chip>
        ) : (
          <Chip tone="warn">
            {summary.restrictedPurchaseCount} purchase
            {summary.restrictedPurchaseCount === 1 ? "" : "s"} inside {summary.minDays} days
          </Chip>
        )}
        <span className="text-xs text-[var(--color-muted)]">
          As of {formatDate(summary.asOf)} · each purchase has its own {daysLabel} clock
        </span>
      </div>
      {top.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">
          Every open purchase is more than {summary.minDays} days old.
        </p>
      ) : (
        <ul className="space-y-2 text-sm">
          {top.map((row) => (
            <li
              key={`${row.owner}-${row.account}-${row.stock}-${row.status.lot.acquiredOn}-${row.status.lot.reference ?? ""}`}
              className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface-muted)] px-3 py-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">
                  {row.stock}{" "}
                  <span className="text-xs font-normal text-[var(--color-muted)]">
                    ({row.account})
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <OwnerChip owner={row.owner} />
                  <Chip tone="warn">
                    {row.status.daysRemaining} day
                    {row.status.daysRemaining === 1 ? "" : "s"} to go · until{" "}
                    {formatDate(row.status.freeOn)}
                  </Chip>
                </div>
              </div>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                {formatLotLabel(row.status.lot)} · {qty(row.status.lot.qty)}{" "}
                shares still held from this purchase
              </p>
            </li>
          ))}
        </ul>
      )}
      {summary.restrictedPurchaseCount > top.length ? (
        <p className="text-xs text-[var(--color-muted)]">
          +{summary.restrictedPurchaseCount - top.length} more on Portfolio
        </p>
      ) : null}
    </div>
  );
}

export function HoldingLotsTable({ holding }: { holding: StockResult }) {
  const asOf = todayIso();
  const pad = holdingPad(holding, asOf);
  if (!holding.openLots?.length) {
    return (
      <p className="text-xs text-[var(--color-muted)]">No open purchase lots.</p>
    );
  }

  return (
    <div className="data-table-wrap overflow-x-auto">
      <table className="data-table min-w-[28rem] text-left text-xs">
        <thead className="text-[var(--color-muted)]">
          <tr>
            <th scope="col" className="pb-1.5 font-medium">
              Purchase date
            </th>
            <th scope="col" className="pb-1.5 font-medium">
              Source
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              Quantity
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              Days held
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              30-day clock
            </th>
          </tr>
        </thead>
        <tbody>
          {pad.statuses.map((s) => (
            <tr
              key={`${s.lot.acquiredOn}-${s.lot.reference ?? ""}-${s.lot.qty}`}
              className="border-t border-[var(--color-line)]"
            >
              <td className="col-num py-1.5">
                {formatDate(s.lot.acquiredOn)}
              </td>
              <td className="py-1.5">{s.lot.source}</td>
              <td className="col-num py-1.5 text-right tabular">
                {qty(s.lot.qty)}
              </td>
              <td className="col-num py-1.5 text-right tabular">{s.daysHeld}</td>
              <td className="col-num py-1.5 text-right">
                {s.restricted ? (
                  <Chip tone="warn">
                    {s.daysRemaining} day{s.daysRemaining === 1 ? "" : "s"} to
                    go · until {formatDate(s.freeOn)}
                  </Chip>
                ) : (
                  <Chip tone="neutral">Past 30 days</Chip>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[10px] text-[var(--color-muted)]">
        30 calendar days from each purchase. A sale uses the oldest lots first.
        Gain / loss is worked out on average cost, separately from this clock.
      </p>
    </div>
  );
}
