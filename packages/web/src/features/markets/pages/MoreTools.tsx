/**
 * The investment tools worth keeping, in one list: Risk, Strategy and Alerts.
 * Watchlist (the Market scan replaced it), Decisions (a diary) and Coach (a
 * retelling of Today and Risk) were retired in 0.15.0.
 */

import { Link } from "react-router-dom";
import { SectionTabs } from "@/shell/SectionTabs";
import { Card, PageHeader } from "@/shared/ui";

const TOOLS: ReadonlyArray<{ to: string; label: string; what: string }> = [
  { to: "/risk", label: "Risk", what: "How concentrated the investments are, and what funds really hold" },
  { to: "/settings/policy", label: "Strategy", what: "The rules the site applies: cash to invest each month, tiny-position size, actions a week" },
  { to: "/markets/alerts", label: "Alerts", what: "Phone alerts: Market scan changes and your own price rules" },
];

export function MoreToolsPage() {
  return (
    <div>
      <PageHeader title="More tools" />
      <SectionTabs section="research" />
      <Card padding={false} className="max-w-xl divide-y divide-[var(--color-line)] overflow-hidden">
        {TOOLS.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--color-surface-muted)]"
          >
            <span>
              <span className="block text-sm font-semibold text-[var(--color-ink)]">{t.label}</span>
              <span className="block text-xs text-[var(--color-muted)]">{t.what}</span>
            </span>
            <span aria-hidden className="text-[var(--color-muted)]">›</span>
          </Link>
        ))}
      </Card>
    </div>
  );
}
