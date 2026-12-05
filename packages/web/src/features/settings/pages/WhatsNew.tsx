import {
  APP_VERSION,
  CHANGELOG,
  formatReleaseDate,
} from "@/features/settings/lib/changelog";
import { HOUSEHOLD_GUIDE_PATH } from "@/features/settings/lib/householdGuide";
import { Card, Chip, PageHeader } from "@/shared/ui";
import { Link } from "react-router-dom";

/** Newest releases in full; the long tail folds so the page is not 60 screens on a phone. */
const RECENT = 5;

export function WhatsNewPage() {
  const recent = CHANGELOG.slice(0, RECENT);
  const older = CHANGELOG.slice(RECENT);
  return (
    <div>
      <PageHeader
        title="What's new"
        subtitle="The version running on this site, and what changed in each release."
        meta={<Chip tone="accent">Version {APP_VERSION}</Chip>}
      />

      <p className="mb-5 max-w-xl text-sm leading-relaxed text-[var(--color-muted)]">
        For how to use Scout, the watchlist and Holding Decide day to day, open the{" "}
        <Link
          to={HOUSEHOLD_GUIDE_PATH}
          className="font-semibold text-[var(--color-accent)] hover:underline"
        >
          Household guide
        </Link>
        .
      </p>

      <ol className="max-w-xl space-y-4">
        {recent.map((release, i) => {
          const current = i === 0;
          return (
            <li key={release.version}>
              <Card
                className={
                  current
                    ? "border-[var(--color-accent)]/25 bg-[var(--color-wash-accent)] shadow-none"
                    : undefined
                }
              >
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-[var(--color-ink)]">
                    Version {release.version}
                  </h2>
                  {current ? <Chip tone="accent">On this site</Chip> : null}
                  <span className="text-xs text-[var(--color-muted)]">
                    {formatReleaseDate(release.date)}
                  </span>
                </div>
                <p className="mb-3 text-sm font-medium text-[var(--color-ink-secondary)]">
                  {release.title}
                </p>
                <ul className="space-y-1.5 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                  {release.notes.map((note) => (
                    <li key={note} className="flex gap-2">
                      <span
                        className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--color-accent)]"
                        aria-hidden
                      />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          );
        })}
      </ol>

      {older.length > 0 ? (
        <details className="group mt-4 max-w-xl">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3.5 text-sm font-semibold shadow-[var(--shadow-card)] [&::-webkit-details-marker]:hidden">
            Earlier releases ({older.length})
            <span
              aria-hidden
              className="text-[var(--color-muted)] transition-transform group-open:rotate-90"
            >
              ›
            </span>
          </summary>
          <ul className="mt-2 divide-y divide-[var(--color-line)] rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
            {older.map((release) => (
              <li key={release.version}>
                <details className="group/rel">
                  <summary className="flex min-h-11 cursor-pointer list-none items-baseline gap-2 px-3.5 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                    <span className="shrink-0 font-semibold tabular text-[var(--color-ink)]">
                      {release.version}
                    </span>
                    <span className="min-w-0 flex-1 text-[var(--color-ink-secondary)]">
                      {release.title}
                    </span>
                    <span className="shrink-0 text-xs text-[var(--color-muted)]">
                      {formatReleaseDate(release.date)}
                    </span>
                  </summary>
                  <ul className="space-y-1.5 px-3.5 pb-3 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                    {release.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
