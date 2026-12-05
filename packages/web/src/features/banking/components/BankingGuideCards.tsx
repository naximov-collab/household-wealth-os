/** Static how-to cards at the top of Bank accounts. */

import { Link } from "react-router-dom";
import { Card, CardHeader } from "@/shared/ui";

const guideLink = "font-semibold text-[var(--color-accent)] underline";

export function UploadPathCard() {
  return (
    <Card className="mb-5 border-[var(--color-accent)]/20 bg-[var(--color-wash-accent)] shadow-none">
      <CardHeader
        title="How to import statements"
        meta="Import shows on Categories · Plan needs one more step"
      />
      <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
        <li>
          <strong>Add account</strong> for each statement you download (NatWest
          current, Monzo current, Monzo Flex as buy now, pay later). Savings
          pots only need a balance.
        </li>
        <li>
          Under <strong>Import statement</strong>, pick that account, then
          choose its CSV. Repeat for each account; every row is tagged with the
          account you picked.
        </li>
        <li>
          Open{" "}
          <Link className={guideLink} to="/cashflow/history">
            Categories
          </Link>{" "}
          for real month-by-month totals, and to re-tag, edit, or delete
          transactions.
        </li>
        <li>
          Optional: <strong>Push to cashflow</strong> seeds the{" "}
          <Link className={guideLink} to="/cashflow/forecast">
            Plan
          </Link>{" "}
          with monthly <em>averages</em> — flat future months, not the statement.
        </li>
      </ol>
    </Card>
  );
}

export function OpenBankingCard() {
  return (
    <Card className="mb-5">
      <CardHeader title="Open Banking" meta="Not connected yet" />
      <p className="text-sm leading-relaxed text-[var(--color-muted)]">
        Live bank feeds need a regulated UK provider and your consent, and that
        is not set up yet. Until then, keep balances up to date by hand or
        import statement CSVs below. Nothing you enter now will need redoing
        when feeds arrive.
      </p>
    </Card>
  );
}
