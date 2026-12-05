import type { BankAccount } from "@investment-tracker/core";
import { ACCOUNT_TYPES } from "@/features/banking/components/AccountForm";
import { Button, Card, Chip, EmptyHint } from "@/shared/ui";
import { formatDate, gbp } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";

const groupLabelClass =
  "text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase";

const SOURCE_LABELS: Record<BankAccount["source"], string> = {
  manual: "Balance typed in",
  csv: "Statement import",
  open_banking: "Open Banking",
};

/** Savings first (manual balances), then current / cards / other. */
export function AccountList({
  savingsAccounts,
  otherAccounts,
  isReadOnly,
  onEdit,
  onDelete,
}: {
  savingsAccounts: BankAccount[];
  otherAccounts: BankAccount[];
  isReadOnly: boolean;
  onEdit: (a: BankAccount) => void;
  onDelete: (a: BankAccount) => void;
}) {
  if (savingsAccounts.length === 0 && otherAccounts.length === 0) {
    return (
      <Card>
        <EmptyHint>
          No accounts yet. Use <strong>Add account</strong> for a current
          account or card, or <strong>Add savings</strong> for a pot you only
          need the balance of.
        </EmptyHint>
      </Card>
    );
  }
  const renderCard = (a: BankAccount) => (
    <AccountCard
      key={a.id}
      a={a}
      isReadOnly={isReadOnly}
      onEdit={() => onEdit(a)}
      onDelete={() => onDelete(a)}
    />
  );
  return (
    <>
      {savingsAccounts.length > 0 ? (
        <p className={groupLabelClass}>Savings · balances typed in</p>
      ) : null}
      {savingsAccounts.map(renderCard)}
      {otherAccounts.length > 0 && savingsAccounts.length > 0 ? (
        <p className={`pt-2 ${groupLabelClass}`}>Current · cards · other</p>
      ) : null}
      {otherAccounts.map(renderCard)}
    </>
  );
}

function AccountCard({
  a,
  isReadOnly,
  onEdit,
  onDelete,
}: {
  a: BankAccount;
  isReadOnly: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const isSavings = a.type === "savings";
  return (
    <Card>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="font-semibold">{a.label}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Chip>{ACCOUNT_TYPES.find((t) => t.id === a.type)?.label}</Chip>
            <Chip>{personLabel(a.person)}</Chip>
            {a.includeInCashBuffer ? (
              <Chip tone="accent">Cash buffer</Chip>
            ) : null}
            {isSavings ? (
              <Chip tone="neutral">Balance typed in</Chip>
            ) : (
              <Chip tone="neutral">{SOURCE_LABELS[a.source] ?? a.source}</Chip>
            )}
          </div>
          <p className="mt-1.5 text-lg font-semibold tabular">
            {gbp(a.balance, 2)}
            <span className="ml-2 text-xs font-normal text-[var(--color-muted)]">
              as of {formatDate(a.asOf)}
            </span>
          </p>
          {a.institution ? (
            <p className="text-xs text-[var(--color-muted)]">{a.institution}</p>
          ) : null}
          {a.notes ? (
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">{a.notes}</p>
          ) : null}
        </div>
        {!isReadOnly ? (
          <div className="flex shrink-0 gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={onEdit}
              aria-label={`Edit ${a.label}`}
            >
              Edit
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={onDelete}
              aria-label={`Delete ${a.label}`}
            >
              Delete
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
