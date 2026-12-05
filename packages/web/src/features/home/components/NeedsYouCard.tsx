import { useState } from "react";
import { Link } from "react-router-dom";
import type { HouseholdAlert } from "@investment-tracker/core";
import { dismissServerAlert } from "@/features/home/lib/serverAlertsStore";
import type { FiredAlert } from "@/features/settings/lib/phoneAlerts";
import { routeActionLabel } from "@/shared/actionCopy";
import { Card, IconTile, InfoTip, SectionTitle } from "@/shared/ui";
import { IconAlert } from "@/shared/icons";

const linkClass =
  "inline-flex min-h-11 items-center text-xs font-semibold text-[var(--color-accent)] hover:underline md:min-h-0";

const SEVERITY_RANK: Record<HouseholdAlert["severity"], number> = {
  high: 0,
  medium: 1,
  low: 2,
  info: 3,
};
/** Most important first; the rest wait behind "Show more" so Today stays short. */
const ALERTS_SHOWN = 3;

/**
 * The one list of what needs the household (see useNeedsYou): unopened phone
 * alerts, then household flags. What to do with investments is in This week.
 */
export function NeedsYouCard({
  alerts,
  serverAlerts = [],
}: {
  alerts: HouseholdAlert[];
  /** Phone alerts not opened yet (Market scan changes, your price rules). */
  serverAlerts?: FiredAlert[];
}) {
  const [showAll, setShowAll] = useState(false);
  if (alerts.length === 0 && serverAlerts.length === 0) {
    return (
      <section className="mb-6" id="attention">
        <SectionTitle title="Needs you" info={<InfoTip term="needsYou" />} />
        <Card className="shadow-none">
          <p className="text-sm text-[var(--color-muted)]">Nothing needs you right now.</p>
        </Card>
      </section>
    );
  }
  const ranked = [...alerts].sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );
  const shown = showAll ? ranked : ranked.slice(0, ALERTS_SHOWN);
  const hidden = ranked.length - shown.length;

  return (
    <section className="mb-6" id="attention">
      <SectionTitle
        title="Needs you"
        hint="What happened, and what to do about it"
        info={<InfoTip term="needsYou" />}
      />
      <Card className="border-[var(--color-warn)]/30 bg-[var(--color-wash-warn)] shadow-none">
        {serverAlerts.length > 0 ? (
          <div className="mb-3 border-b border-[var(--color-warn)]/20 pb-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              Alerts · not opened yet
            </p>
            <ul className="divide-y divide-[var(--color-warn)]/20">
              {serverAlerts.slice(0, 5).map((a) => (
                <li key={a.id}>
                  <Link
                    to={`/markets/holding/${encodeURIComponent(a.symbol)}`}
                    onClick={() => dismissServerAlert(a.id)}
                    className="flex min-h-11 items-start gap-3 py-2"
                  >
                    <IconTile tone="negative" className="mt-0.5 h-8 w-8">
                      <IconAlert size={14} />
                    </IconTile>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-[var(--color-ink)]">
                        {a.symbol}
                      </span>
                      <span className="block text-xs leading-relaxed text-[var(--color-ink-secondary)]">
                        {a.message}
                      </span>
                    </span>
                    <span aria-hidden className="mt-1 text-[var(--color-muted)]">
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {serverAlerts.length > 5 ? (
              <Link to="/markets/alerts" className={linkClass}>
                All {serverAlerts.length} alerts
              </Link>
            ) : null}
          </div>
        ) : null}
        {alerts.length > 0 ? (
          <ul className="divide-y divide-[var(--color-warn)]/20">
            {shown.map((a) => {
              // One tappable row; the icon colour carries the severity, so no extra chip.
              const row = (
                <>
                  <IconTile
                    tone={
                      a.severity === "high"
                        ? "negative"
                        : a.severity === "medium"
                          ? "warn"
                          : "info"
                    }
                    className="mt-0.5 h-8 w-8"
                  >
                    <IconAlert size={14} />
                  </IconTile>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-snug text-[var(--color-ink)]">
                      {a.title}
                    </span>
                    {a.body ? (
                      <span className="mt-0.5 block truncate text-xs text-[var(--color-ink-secondary)]">
                        {a.body}
                      </span>
                    ) : null}
                  </span>
                </>
              );
              return (
                <li key={a.id}>
                  {a.href ? (
                    <Link
                      to={a.href}
                      aria-label={`${a.title} — ${routeActionLabel(a.href)}`}
                      className="flex min-h-11 items-start gap-3 py-2"
                    >
                      {row}
                      <span aria-hidden className="mt-1 text-[var(--color-muted)]">
                        ›
                      </span>
                    </Link>
                  ) : (
                    <div className="flex items-start gap-3 py-2">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        {hidden > 0 || (showAll && ranked.length > ALERTS_SHOWN) ? (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
          >
            {showAll ? "Show fewer" : `Show ${hidden} more`}
          </button>
        ) : null}
      </Card>
    </section>
  );
}
