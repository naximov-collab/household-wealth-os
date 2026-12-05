/** Tax to set aside so far, per person, from the year's entries. */

import type { TaxSoFar } from "@investment-tracker/core";
import { Card, CardHeader } from "@/shared/ui";
import { gbpPrecise } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";

const OPTION = { actual: "actual expenses", allowance: "£1,000 property allowance" } as const;

export function SetAsideCard({ result }: { result: TaxSoFar }) {
  if (!result.year) return null;
  const people = result.people;
  return (
    <Card className="mb-4">
      <CardHeader
        title="Tax to set aside so far"
        meta={`${result.entries} entries · estimate from what's recorded, not a full-year forecast`}
      />
      <p className="text-[length:var(--text-hero)] font-semibold tabular tracking-tight text-[var(--color-ink)]" data-testid="tax-set-aside-total">
        {gbpPrecise(result.total)}
      </p>
      <ul className="mt-3 divide-y divide-[var(--color-line)]">
        {people.map((p) => (
          <li key={p.person} className="py-2.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-[var(--color-ink)]">{personLabel(p.person)}</span>
              <span className="font-semibold tabular text-[var(--color-ink)]">{gbpPrecise(p.total)}</span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              {[
                p.selfEmployedProfit ? `${gbpPrecise(p.selfEmployedProfit)} self-employed profit` : null,
                p.propertyIncome || p.propertyProfit
                  ? `${gbpPrecise(p.propertyProfit)} property profit (${OPTION[p.option]})`
                  : null,
                p.class4 ? `income tax ${gbpPrecise(p.incomeTax)} + Class 4 NI ${gbpPrecise(p.class4)}` : null,
                p.financeCredit ? `after ${gbpPrecise(p.financeCredit)} mortgage interest credit` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Nothing taxable recorded yet"}
            </p>
            {p.paymentsOnAccount > 0 ? (
              <p className="mt-0.5 text-xs text-[var(--color-ink-secondary)]">
                Payments on account already set: {gbpPrecise(p.paymentsOnAccount)}
                {p.paymentsOnAccountNote ? ` (${p.paymentsOnAccountNote})` : ""} · still to cover{" "}
                <span className="font-semibold tabular">{gbpPrecise(p.stillToCover)}</span>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-[var(--color-muted)]">
        A salary taxed through PAYE counts only for the extra tax the other income adds on top. Each person uses
        whichever of actual expenses or the £1,000 property allowance leaves less tax. Not tax advice.
      </p>
    </Card>
  );
}
