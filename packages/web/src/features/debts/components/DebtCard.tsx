import {
  bnplSuggestedInstalment,
  liabilityKindLabel,
  monthlyInterest,
  monthsToPayoff,
  type LiabilityRecord,
  type PropertyRecord,
} from "@investment-tracker/core";
import { Button, Card, Chip } from "@/shared/ui";
import { gbp } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import { KINDS } from "@/features/debts/components/DebtForm";

/** Compact card actions — sit beside the body, not a full-width footer.
 *  `!` overrides Button `sm`’s touch min-height (cn does not tw-merge). */
const actionBtn =
  "!h-8 !min-h-8 !min-w-0 !px-2.5 !py-0 text-[11px] font-medium leading-none";

export function DebtCard({
  liability: l,
  linkedProperty,
  readOnly,
  onEdit,
  onRemove,
}: {
  liability: LiabilityRecord;
  linkedProperty: PropertyRecord | undefined;
  readOnly: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const interest = monthlyInterest(l.balance, l.aprPct);
  const payoff =
    l.minPayment && l.minPayment > 0
      ? monthsToPayoff(l.balance, l.aprPct, l.minPayment)
      : null;
  const isBnpl = l.kind === "bnpl";
  const instalmentHint = isBnpl ? bnplSuggestedInstalment(l) : null;

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-tight">{l.label}</h3>
          <div className="mt-1 flex flex-wrap gap-1">
            <Chip tone={isBnpl ? "accent" : undefined}>
              {KINDS.find((k) => k.id === l.kind)?.label ??
                liabilityKindLabel(l.kind)}
            </Chip>
            <Chip>{personLabel(l.person)}</Chip>
            {l.aprPct > 0 ? (
              <Chip tone="warn">{l.aprPct.toFixed(1)}% APR</Chip>
            ) : (
              <Chip tone="accent">0% APR</Chip>
            )}
          </div>
          <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-[11px] text-[var(--color-muted)]">Balance</dt>
              <dd className="font-medium tabular leading-tight text-[var(--color-negative)]">
                {gbp(l.balance, 0)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--color-muted)]">
                Interest /mo
              </dt>
              <dd className="font-medium tabular leading-tight">
                {gbp(interest, 0)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--color-muted)]">
                {isBnpl ? "Next instalment" : "Minimum payment"}
              </dt>
              <dd className="font-medium tabular leading-tight">
                {l.minPayment != null
                  ? gbp(l.minPayment, 0)
                  : instalmentHint != null
                    ? `~${gbp(instalmentHint, 0)}`
                    : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--color-muted)]">
                {isBnpl ? "Instalments left" : "Months to clear"}
              </dt>
              <dd className="font-medium tabular leading-tight">
                {isBnpl
                  ? l.termMonths != null
                    ? `${l.termMonths}`
                    : payoff != null
                      ? `~${payoff}`
                      : "—"
                  : payoff != null
                    ? `~${payoff} months`
                    : "—"}
              </dd>
            </div>
          </dl>
          {linkedProperty ? (
            <p className="mt-1 text-[11px] text-[var(--color-muted)]">
              Secured on {linkedProperty.label}
            </p>
          ) : null}
          {isBnpl && l.notes ? (
            <p className="mt-1 text-[11px] leading-snug text-[var(--color-muted)]">
              {l.notes}
            </p>
          ) : null}
        </div>
        {!readOnly ? (
          <div className="flex shrink-0 flex-col gap-1">
            <Button
              variant="secondary"
              size="sm"
              className={actionBtn}
              onClick={onEdit}
              aria-label={`Edit ${l.label}`}
            >
              Edit
            </Button>
            <Button
              variant="danger"
              size="sm"
              className={actionBtn}
              onClick={onRemove}
              aria-label={`Delete ${l.label}`}
            >
              Delete
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
