/**
 * Page-wide warning when this device's changes have not reached the household
 * copy for a while. The small Retry mark in the corner was easy to miss — from
 * September to November 2026 nothing saved and nobody noticed.
 */

import { Link } from "react-router-dom";
import type { SyncPresentation } from "@/features/sync/useSyncPresentation";
import { formatDateTimeShort } from "@/shared/format";

export function UnsavedBanner({ sync }: { sync: SyncPresentation }) {
  const w = sync.warning;
  if (!w) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-[var(--radius-card)] border border-[var(--color-negative)]/30 bg-[var(--color-negative-soft)] px-3.5 py-3 text-sm text-[var(--color-ink)]"
    >
      <p className="font-semibold">Changes on this device are not saved</p>
      <p className="mt-0.5 text-[var(--color-ink-secondary)]">
        Nothing from here has reached the household copy since{" "}
        {formatDateTimeShort(w.since)}, so other devices cannot see it. Keep
        this page open and try again.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void sync.retry()}
          disabled={sync.retrying}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] bg-[var(--color-ink)] px-4 text-sm font-medium text-[var(--color-on-strong)] disabled:opacity-60 md:min-h-9"
        >
          {sync.retrying ? "Trying…" : "Try again"}
        </button>
        <Link
          to="/settings"
          className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--color-ink-secondary)] underline md:min-h-0"
        >
          Details in Settings
        </Link>
      </div>
    </div>
  );
}
