import {
  daysToMaturity,
  exerciseCost,
  intrinsicValue,
  optionsMarketValue,
  vestProgress,
  type EquityGrant,
} from "@investment-tracker/core";
import { Button, Card, Chip } from "@/shared/ui";
import { formatDate, gbp, ratioPct } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import {
  SCHEMES,
  STATUSES,
} from "@/features/equity/components/EquityGrantForm";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--color-muted)]">{label}</dt>
      <dd className="font-medium tabular">{value}</dd>
    </div>
  );
}

export function EquityGrantCard({
  grant: g,
  asOf,
  readOnly,
  onEdit,
  onRemove,
}: {
  grant: EquityGrant;
  asOf: string;
  readOnly: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const market = optionsMarketValue(g);
  const gain = intrinsicValue(g);
  const cost = exerciseCost(g);
  const progress = vestProgress(g, asOf);
  const days = daysToMaturity(g, asOf);

  return (
    <Card>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{g.label}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Chip>{SCHEMES.find((s) => s.id === g.scheme)?.label}</Chip>
            <Chip>{personLabel(g.person)}</Chip>
            <Chip tone="accent">
              {STATUSES.find((s) => s.id === g.status)?.label}
            </Chip>
            {g.ticker ? <Chip tone="accent">{g.ticker}</Chip> : null}
          </div>
          {/* EquatePlus-style headline */}
          <div className="mt-2">
            <p className="text-2xl font-semibold tabular">{gbp(market, 2)}</p>
            <p className="text-sm text-[var(--color-muted)]">
              {g.quantity.toLocaleString()} options
              {g.shareMark > 0 ? ` · share price ${gbp(g.shareMark, 2)}` : ""}
              {g.markAsOf ? ` (${formatDate(g.markAsOf)})` : ""}
            </p>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            <Stat label="Estimated gain" value={gbp(gain, 2)} />
            <Stat label="Option price" value={gbp(g.optionPrice, 4)} />
            <Stat label="Cost to exercise" value={gbp(cost, 2)} />
            <Stat
              label="Monthly saving"
              value={
                g.monthlyContribution != null
                  ? gbp(g.monthlyContribution, 2)
                  : "—"
              }
            />
            <Stat
              label="Bonus at maturity"
              value={
                g.bonusAtMaturity != null ? gbp(g.bonusAtMaturity, 2) : "—"
              }
            />
            <Stat label="Through the cycle" value={ratioPct(progress * 100)} />
            <div className="sm:col-span-3">
              <dt className="text-xs text-[var(--color-muted)]">Maturity</dt>
              <dd className="font-medium">
                {formatDate(g.maturityDate)}
                {days >= 0 ? ` (${days} days)` : " · matured"}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] text-[var(--color-muted)]">
            Market value = options × share price · gain = (share price − option
            price) × options
          </p>
        </div>
        {!readOnly ? (
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" size="sm" onClick={onEdit}>
              Edit grant
            </Button>
            <Button variant="danger" size="sm" onClick={onRemove}>
              Delete grant
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
