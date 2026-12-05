/**
 * Journal / clearance chips for a stock name or ticker (Portfolio, Transactions).
 */

import { Link } from "react-router-dom";
import { processLinksForStock } from "@/features/markets/lib/processLinks";

export function ProcessLinksChips({
  stock,
  ticker,
}: {
  stock: string;
  ticker?: string | null;
}) {
  const links = processLinksForStock(ticker || stock);
  const sym = links.ticker;
  if (!sym && !links.journal && !links.clearance) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-[11px]">
      {links.journal ? (
        <Link
          to="/markets/journal"
          className="font-semibold text-[var(--color-accent)] hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          Journal {links.journal.action}
          {links.journal.hlReference ? ` · ${links.journal.hlReference}` : ""}
        </Link>
      ) : sym ? (
        <Link
          to={`/markets/journal/new?symbol=${encodeURIComponent(sym)}`}
          className="text-[var(--color-muted)] hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          Log decision
        </Link>
      ) : null}
      {links.clearance ? (
        <span className="font-semibold text-[var(--color-ink-secondary)]">
          {links.clearance.state} clearance
        </span>
      ) : null}
    </span>
  );
}
