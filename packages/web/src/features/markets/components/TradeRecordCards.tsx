import type { TradeRecordSummary } from "@/features/markets/lib/tradeRecord";
import { Card, CardHeader, Chip } from "@/shared/ui";
import { gbp } from "@/shared/format";

function pctLabel(x: number | null): string {
  if (x == null) return "—";
  return `${(x * 100).toFixed(0)}%`;
}

function shareLabel(x: number): string {
  const sign = x > 0 ? "+" : "";
  return `${sign}${x.toFixed(2)} sh`;
}

/** Your record + Swing record cards for Performance. */
export function TradeRecordCards({
  record,
}: {
  record: TradeRecordSummary | null;
}) {
  if (!record) return null;
  const { swings, roundTrips, byStock, topRegret } = record;
  const hasSwings = swings.pairCount > 0;
  const hasTrips = roundTrips.pairCount > 0;

  return (
    <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Your record"
          meta="Closed buy → sell round trips from the HL book"
        />
        {!hasTrips ? (
          <p className="text-sm text-[var(--color-muted)]">
            No closed round trips yet. Import more history, or wait until a buy
            and later sell of the same name both land in the book.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Chip tone="neutral">{roundTrips.pairCount} closed</Chip>
              <Chip tone="positive">{roundTrips.wins} wins</Chip>
              <Chip tone="warn">{roundTrips.losses} losses</Chip>
              <Chip tone="accent">
                Hit rate {pctLabel(roundTrips.hitRate)}
              </Chip>
            </div>
            <p className="text-xs text-[var(--color-muted)]">
              Average hold{" "}
              {roundTrips.avgDaysOpen != null
                ? `${Math.round(roundTrips.avgDaysOpen)} days`
                : "—"}
              . Educational scorekeeping — not advice.
            </p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Swing record"
          meta="Sell → buy-back pairs scored in shares, net of the buy-back price"
        />
        {!hasSwings ? (
          <p className="text-sm text-[var(--color-muted)]">
            No sell → buy-back pairs detected yet. Conviction swings will show
            here once a slice is sold and bought back in the same wrapper.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Chip tone="neutral">{swings.pairCount} swings</Chip>
              <Chip
                tone={swings.totalShareDelta >= 0 ? "positive" : "warn"}
              >
                {shareLabel(swings.totalShareDelta)} net
              </Chip>
              <Chip tone="accent">Hit rate {pctLabel(swings.hitRate)}</Chip>
            </div>
            {byStock.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {byStock.slice(0, 5).map((r) => (
                  <li
                    key={r.stock}
                    className="flex justify-between gap-2 text-[var(--color-ink-secondary)]"
                  >
                    <span className="truncate">{r.stock}</span>
                    <span className="shrink-0 tabular">
                      {shareLabel(r.totalShareDelta)} · {r.pairCount}×
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </Card>

      {topRegret.length > 0 ? (
        <Card className="lg:col-span-2">
          <CardHeader
            title="Regret / relief"
            meta="Latest sell of each name vs today’s mark — positive means the sold shares rose"
          />
          <ul className="divide-y divide-[var(--color-line)]">
            {topRegret.slice(0, 6).map((r) => (
              <li
                key={r.stock}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{r.stock}</span>
                  <span className="ml-2 text-xs text-[var(--color-muted)]">
                    sold {r.sellDate}
                  </span>
                </span>
                <span className="tabular">
                  {r.regretGbp == null
                    ? "—"
                    : `${r.regretGbp >= 0 ? "+" : ""}${gbp(r.regretGbp, 0)}`}
                  {r.changePct != null
                    ? ` · ${r.changePct >= 0 ? "+" : ""}${(r.changePct * 100).toFixed(0)}%`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
