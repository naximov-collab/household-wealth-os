import { Link } from "react-router-dom";
import { useAppMode } from "@/features/settings/state/AppModeContext";

/**
 * Demo watermark. On mobile the shell sticks this with the header;
 * on desktop it sticks alone under the top of the content column.
 */
export function DemoBanner({ sticky = true }: { sticky?: boolean }) {
  const { isDemo } = useAppMode();
  if (!isDemo) return null;

  return (
    <div
      role="status"
      className={
        (sticky ? "sticky top-0 z-40 " : "") +
        "flex items-center justify-center gap-x-1.5 border-b border-[var(--color-warn)]/25 bg-[var(--color-warn-soft)] px-3 py-1.5 text-center text-xs font-medium tracking-wide text-[var(--color-ink)] md:px-4"
      }
    >
      <span>Demo data, not your finances</span>
      <span aria-hidden className="text-[var(--color-muted)]">
        ·
      </span>
      <Link
        to="/settings"
        className="inline-flex min-h-8 items-center font-semibold text-[var(--color-warn)] underline decoration-[var(--color-warn)]/40 underline-offset-2 hover:text-[var(--color-ink)] sm:min-h-0"
      >
        Switch to Live
      </Link>
    </div>
  );
}
