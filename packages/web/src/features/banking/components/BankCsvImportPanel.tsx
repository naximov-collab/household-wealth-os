import { Link } from "react-router-dom";
import { cn } from "@/shared/format";
import { TaskRow } from "@/shared/motion";
import {
  bankCsvPhaseLabel,
  describeBankCsvImport,
  type BankCsvImportPhase,
  type BankCsvImportSummary,
} from "@/features/banking/lib/bankCsvImport";
import type { BankCsvImportJob } from "@/features/banking/lib/runBankCsvImport";

type BankCsvImportUi =
  | { phase: "idle" }
  | {
      phase: "reading" | "parsing" | "saving";
      fileName: string;
      percent?: number;
    }
  | { phase: "done"; summary: BankCsvImportSummary }
  | { phase: "error"; fileName: string; message: string };

export function importJobToPanel(job: BankCsvImportJob): BankCsvImportUi {
  if (job.phase === "idle") return { phase: "idle" };
  if (job.phase === "error") {
    return {
      phase: "error",
      fileName: job.fileName,
      message: job.error ?? "Could not import that statement.",
    };
  }
  if (job.phase === "done") {
    if (!job.summary) return { phase: "idle" };
    return { phase: "done", summary: job.summary };
  }
  return {
    phase: job.phase,
    fileName: job.fileName,
    percent: job.targetPercent,
  };
}

export function BankCsvImportPanel({
  status,
  onDismiss,
}: {
  status: BankCsvImportUi;
  onDismiss?: () => void;
}) {
  if (status.phase === "idle") return null;

  if (
    status.phase === "reading" ||
    status.phase === "parsing" ||
    status.phase === "saving"
  ) {
    const copy = bankCsvPhaseLabel(status.phase, status.fileName);
    const progress =
      status.percent ??
      (status.phase === "reading" ? 22 : status.phase === "parsing" ? 55 : 82);
    return (
      <div className="sync-chip-enter mt-3" role="status" aria-live="polite">
        <TaskRow
          title={copy.title}
          meta={`${copy.meta} · you can leave this page`}
          status="running"
          progress={progress}
        />
      </div>
    );
  }

  if (status.phase === "error") {
    return (
      <div className="sync-chip-enter mt-3" role="alert">
        <TaskRow
          title="Could not import that statement"
          meta={`${status.fileName} · ${status.message}`}
          status="failed"
          action={
            onDismiss ? (
              <button
                type="button"
                onClick={onDismiss}
                className="text-xs font-semibold text-[var(--color-muted)] hover:underline"
              >
                Dismiss
              </button>
            ) : null
          }
        />
      </div>
    );
  }

  if (status.phase !== "done") return null;

  const copy = describeBankCsvImport(status.summary);
  const toneCls =
    copy.tone === "ok"
      ? "border-[var(--color-accent)]/25 bg-[var(--color-wash-accent)]"
      : copy.tone === "warn"
        ? "border-[var(--color-warn)]/30 bg-[var(--color-wash-warn)]"
        : "border-[var(--color-negative)]/25 bg-[var(--color-wash-negative)]";
  const markCls =
    copy.tone === "ok"
      ? "bg-[var(--color-positive-soft)] text-[var(--color-positive)]"
      : copy.tone === "warn"
        ? "bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
        : "bg-[var(--color-negative-soft)] text-[var(--color-negative)]";
  return (
    <div
      className={cn(
        "sync-chip-enter mt-3 rounded-[var(--radius-md)] border px-3.5 py-3 shadow-[var(--shadow-sm)]",
        toneCls,
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-start gap-2.5">
          <span
            className={cn(
              "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
              markCls,
            )}
            aria-hidden
          >
            {copy.tone === "ok" ? (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 13l4 4L19 7"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              {copy.title}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-muted)]">
              {copy.detail}
            </p>
          </div>
        </div>
        <Link
          to={copy.href}
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold",
            copy.tone === "ok"
              ? "bg-[var(--color-accent)] text-[var(--color-on-strong)]"
              : "border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]",
          )}
        >
          Open calendar
        </Link>
      </div>
    </div>
  );
}

export function isBankCsvBusy(phase: BankCsvImportPhase): boolean {
  return phase === "reading" || phase === "parsing" || phase === "saving";
}
