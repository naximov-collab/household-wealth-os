import { Button, Card, CardHeader } from "@/shared/ui";

/** Destructive "Clear Live …" actions, each behind a confirm() prompt. */
export function LiveResetCards({
  isReadOnly,
  onClearWealth,
  onClearCashflow,
  onClearBanking,
  onClearTax,
}: {
  isReadOnly: boolean;
  onClearWealth: () => void;
  onClearCashflow: () => void;
  onClearBanking: () => void;
  onClearTax: () => void;
}) {
  return (
    <>
      <Card className="mb-4 max-w-xl">
        <CardHeader
          title="Wealth entries"
          meta="Property · debts · share plans · private holdings · crypto"
        />
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          Clearing leaves Hargreaves Lansdown imports, cashflow, and tax alone.
        </p>
        <Button
          variant="danger"
          disabled={isReadOnly}
          onClick={() => {
            if (
              confirm(
                "Clear all Live property, debts, share plans, private holdings, and crypto? This cannot be undone.",
              )
            ) {
              onClearWealth();
            }
          }}
        >
          Clear Live wealth
        </Button>
      </Card>

      <Card className="mb-4 max-w-xl">
        <CardHeader title="Cashflow" meta="Saved on this device" />
        <Button
          variant="danger"
          disabled={isReadOnly}
          onClick={() => {
            if (
              confirm(
                "Clear the Live cashflow plan? Income, bills, and the cash balance go too.",
              )
            )
              onClearCashflow();
          }}
        >
          Clear Live cashflow
        </Button>
      </Card>

      <Card className="mb-4 max-w-xl">
        <CardHeader
          title="Bank accounts"
          meta="Balances and imported statements"
        />
        <Button
          variant="danger"
          disabled={isReadOnly}
          onClick={() => {
            if (confirm("Clear Live bank accounts and imported transactions?"))
              onClearBanking();
          }}
        >
          Clear Live banking
        </Button>
      </Card>

      <Card className="mb-4 max-w-xl">
        <CardHeader title="Tax" meta="Saved on this device" />
        <Button
          variant="danger"
          disabled={isReadOnly}
          onClick={() => {
            if (confirm("Clear the Live tax figures and checklist?")) onClearTax();
          }}
        >
          Clear Live tax
        </Button>
      </Card>
    </>
  );
}
