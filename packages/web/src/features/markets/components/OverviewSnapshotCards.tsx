/** Performance: profit already taken from sales, with the best and worst fully sold holding. */
import { excludedSales, type TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import { realisedExtremes } from "@/features/markets/lib/realisedExtremes";
import { gbp } from "@/shared/format";
import { Card, CardHeader, InfoTip } from "@/shared/ui";

export function SoldHoldingsCard({
  holdings,
  ownerFilter,
}: {
  holdings: TaggedHolding[];
  ownerFilter: string;
}) {
  const mine = holdings.filter((h) => ownerFilter === "ALL" || h.owner === ownerFilter);
  const realised = mine.reduce((s, h) => s + h.realizedPnl, 0);
  const { best, worst } = realisedExtremes(holdings, ownerFilter);
  const leftOut = excludedSales(holdings, ownerFilter as TaggedHolding["owner"] | "ALL");
  return (
    <Card className="mb-5">
      <CardHeader title="Profit taken from sales" info={<InfoTip term="realised" />} />
      <p className="text-2xl font-semibold tabular tracking-tight">{gbp(realised, 0)}</p>
      {best ? (
        <p className="mt-2 text-sm">
          Best sale{" "}
          <span className="font-semibold text-[var(--color-positive)]">
            {best.stock} ({best.owner}) · {gbp(best.realizedPnl, 0)}
          </span>
        </p>
      ) : null}
      {worst && worst.realizedPnl < 0 ? (
        <p className="mt-1 text-sm">
          Worst sale{" "}
          <span className="font-semibold text-[var(--color-negative)]">
            {worst.stock} ({worst.owner}) · {gbp(worst.realizedPnl, 0)}
          </span>
        </p>
      ) : null}
      {leftOut.total > 0 ? (
        <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
          Leaves out {gbp(leftOut.total, 0)} from selling shares that arrived without a purchase on
          file ({leftOut.stocks.join(", ")}), such as ShareSave shares moved into the ISA.
        </p>
      ) : null}
    </Card>
  );
}
