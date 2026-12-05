import { Link } from "react-router-dom";
import { cn } from "@/shared/format";
import { IconSync } from "@/shared/icons";
import type { SyncPresentation } from "@/features/sync/useSyncPresentation";
import type { SyncTone } from "@/features/sync/syncPresentation";
import type { CsvImportPresentation } from "@/features/banking/lib/useCsvImportPresentation";

function SyncDot({
  tone,
  isDemo,
}: {
  tone: SyncTone;
  isDemo: boolean;
}) {
  const warn = isDemo || tone === "error" || tone === "offline";
  const saving = !isDemo && tone === "saving";
  return (
    <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden>
      {saving ? (
        <span className="sync-dot-ring motion-safe-only absolute inline-flex h-full w-full rounded-full bg-[var(--color-accent)]" />
      ) : null}
      <span
        className={cn(
          "relative inline-flex h-1.5 w-1.5 rounded-full",
          warn ? "bg-[var(--color-warn)]" : "bg-[var(--color-accent)]",
        )}
      />
    </span>
  );
}

function ChipFace({
  sync,
  className,
}: {
  sync: SyncPresentation;
  className?: string;
}) {
  const warn = sync.tone === "error" || sync.tone === "offline";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
        warn
          ? "bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
          : "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
        className,
      )}
    >
      {sync.tone === "saving" || (sync.retrying && sync.tone === "error") ? (
        <span
          className="inline-block h-2 w-2 shrink-0 rounded-full border-[1.5px] border-current border-t-transparent motion-safe-only"
          style={{ animation: "bu-status-spin 0.7s linear infinite" }}
          aria-hidden
        />
      ) : sync.tone === "saved" ? (
        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M5 13l4 4L19 7"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <IconSync size={9} />
      )}
      {sync.label}
    </span>
  );
}

function SyncChip({
  sync,
  className,
}: {
  sync: SyncPresentation;
  className?: string;
}) {
  const inner = <ChipFace sync={sync} />;
  const body = sync.canRetry ? (
    <button
      type="button"
      onClick={() => void sync.retry()}
      disabled={sync.retrying}
      className="rounded-full disabled:opacity-60"
      aria-label={
        sync.tone === "offline"
          ? "Household store is offline. Retry now"
          : "Household sync failed. Retry now"
      }
    >
      {inner}
    </button>
  ) : (
    <Link to="/settings" className="rounded-full" aria-label="Sync details">
      {inner}
    </Link>
  );

  return (
    <span
      className={cn(
        "grid transition-[grid-template-columns] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        sync.visible ? "grid-cols-[1fr] shrink-0" : "grid-cols-[0fr] min-w-0",
        className,
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      <span
        className={cn(
          "min-w-0 overflow-hidden",
          sync.visible && "sync-chip-enter motion-safe-only",
        )}
      >
        {sync.visible ? body : null}
      </span>
    </span>
  );
}

function ImportProgressChip({
  imp,
  className,
}: {
  imp: CsvImportPresentation;
  className?: string;
}) {
  const warn = imp.tone === "error" || imp.tone === "warn";
  const running =
    imp.phase === "reading" ||
    imp.phase === "parsing" ||
    imp.phase === "saving";
  const body = (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
        warn
          ? "bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
          : "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
        running && "wo-import-chip-run motion-safe-only",
      )}
    >
      <ImportRing percent={imp.percent} done={imp.phase === "done"} />
      <span className="tabular">{imp.label}</span>
    </span>
  );

  return (
    <span
      className={cn(
        "grid transition-[grid-template-columns] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        imp.visible ? "grid-cols-[1fr] shrink-0" : "grid-cols-[0fr] min-w-0",
        className,
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      <span
        className={cn(
          "min-w-0 overflow-hidden",
          imp.visible && "sync-chip-enter motion-safe-only",
        )}
      >
        {imp.visible ? (
          <Link
            to={imp.phase === "done" ? imp.href : "/accounts"}
            className="rounded-full"
            aria-label={
              imp.phase === "done"
                ? `Statement imported ${imp.label}. Open Categories`
                : `Importing ${imp.fileName} ${imp.label}`
            }
          >
            {body}
          </Link>
        ) : null}
      </span>
    </span>
  );
}

function ImportRing({ percent, done }: { percent: number; done: boolean }) {
  const r = 5.25;
  const c = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, percent)) / 100;
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 14 14"
      className={cn(
        "shrink-0",
        !done && "wo-import-ring motion-safe-only",
      )}
      aria-hidden
    >
      <circle
        cx="7"
        cy="7"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1.6"
      />
      <circle
        cx="7"
        cy="7"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - p)}
        transform="rotate(-90 7 7)"
        className="wo-import-ring-arc"
      />
      {done ? (
        <path
          d="M4.2 7.1l1.7 1.7 3.9-3.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

export function LiveSyncRow({
  isDemo,
  sync,
  csvImport,
}: {
  isDemo: boolean;
  sync: SyncPresentation;
  csvImport?: CsvImportPresentation;
}) {
  const showImport = !isDemo && csvImport?.visible;
  return (
    <div
      className="flex min-w-0 items-center gap-2"
      data-sync-tone={isDemo ? "demo" : sync.tone}
    >
      <SyncDot tone={sync.tone} isDemo={isDemo} />
      <p className="text-[11px] font-medium leading-none text-[var(--color-ink-secondary)]">
        {isDemo ? "Demo dataset" : "Live data"}
      </p>
      {showImport && csvImport ? <ImportProgressChip imp={csvImport} /> : null}
      {isDemo || showImport ? null : <SyncChip sync={sync} />}
    </div>
  );
}

export function MobileSyncDock({
  isDemo,
  sync,
  csvImport,
  hidden,
}: {
  isDemo: boolean;
  sync: SyncPresentation;
  csvImport?: CsvImportPresentation;
  hidden?: boolean;
}) {
  if (isDemo) return null;
  const open = (sync.visible || !!csvImport?.visible) && !hidden;
  return (
    <div
      className={cn(
        "pointer-events-none fixed z-40 md:hidden",
        "bottom-[calc(3.5rem+max(0.75rem,env(safe-area-inset-bottom)))] left-3",
        "transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        open ? "translate-y-0 opacity-100" : "translate-y-1.5 opacity-0",
      )}
      aria-hidden={!open}
    >
      <div
        className={cn(
          "pointer-events-auto rounded-full border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 shadow-[var(--shadow-card)]",
          open ? "" : "pointer-events-none",
        )}
      >
        <LiveSyncRow isDemo={false} sync={sync} csvImport={csvImport} />
      </div>
    </div>
  );
}

export function HeaderLiveBadge({
  isDemo,
  sync,
  csvImport,
}: {
  isDemo: boolean;
  sync: SyncPresentation;
  csvImport?: CsvImportPresentation;
}) {
  const importing = !isDemo && !!csvImport?.visible;
  const warn =
    isDemo ||
    (!importing && (sync.tone === "error" || sync.tone === "offline")) ||
    csvImport?.tone === "error";
  const saving = !isDemo && !importing && sync.tone === "saving";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold",
        warn
          ? "bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
          : "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
      )}
    >
      {importing && csvImport ? (
        <>
          <ImportRing
            percent={csvImport.percent}
            done={csvImport.phase === "done"}
          />
          <span className="tabular">{csvImport.label}</span>
        </>
      ) : (
        <>
          <span className="relative flex h-1.5 w-1.5" aria-hidden>
            {saving ? (
              <span className="sync-dot-ring motion-safe-only absolute inline-flex h-full w-full rounded-full bg-[var(--color-accent)]" />
            ) : null}
            <span
              className={cn(
                "relative inline-flex h-1.5 w-1.5 rounded-full",
                warn ? "bg-[var(--color-warn)]" : "bg-current",
              )}
            />
          </span>
          {isDemo ? "Demo" : "Live"}
        </>
      )}
    </span>
  );
}
