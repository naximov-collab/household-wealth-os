/**
 * Capture page sub-panels: aggregate history file controls and the
 * per-owner "book loaded" summaries with household actions.
 */

import { useRef } from "react";
import { Link } from "react-router-dom";
import { OwnerChip } from "@/shared/OwnerChip";
import { Button, Chip, Money } from "@/shared/ui";
import { formatDateTime, gbp } from "@/shared/format";
import { downloadHistoryFile } from "@/features/markets/lib/historyStore";
import type {
  OwnerImportSource,
  OwnerTag,
} from "@/features/markets/lib/portfolioTypes";

type HistoryStat = {
  owner: OwnerTag;
  rows: number;
  batches: number;
  updatedAt?: string;
};

export function CaptureHistoryPanel({
  stats,
  isDemo,
  onRestoreJson,
}: {
  stats: HistoryStat[];
  isDemo: boolean;
  onRestoreJson: (files: FileList | null) => void;
}) {
  const historyInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface-muted)] px-4 py-3">
      <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
        Stored history
      </p>
      <ul className="mt-2 space-y-1.5 text-xs text-[var(--color-ink)]">
        {stats.map((s) => (
          <li key={s.owner} className="flex flex-wrap items-center gap-2">
            <OwnerChip owner={s.owner} />
            <span className="tabular">
              {s.rows} row{s.rows === 1 ? "" : "s"}
            </span>
            <span className="text-[var(--color-muted)]">
              · {s.batches} upload{s.batches === 1 ? "" : "s"}
              {s.updatedAt ? ` · updated ${formatDateTime(s.updatedAt)}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => downloadHistoryFile()}
          disabled={isDemo}
        >
          Download history
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => historyInputRef.current?.click()}
          disabled={isDemo}
        >
          Restore history
        </Button>
        <input
          ref={historyInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="History backup file"
          onChange={(e) => onRestoreJson(e.target.files)}
        />
      </div>
    </div>
  );
}

export function CaptureBookSources({
  sources,
  isDemo,
  pricing,
  totalMarketValue,
  totalUnrealised,
  priceErrors,
  onClearOwner,
  onClearAll,
  onRefreshPrices,
}: {
  sources: OwnerImportSource[];
  isDemo: boolean;
  pricing: boolean;
  totalMarketValue: number | null | undefined;
  totalUnrealised: number | null | undefined;
  priceErrors: string[];
  onClearOwner: (owner: OwnerTag) => void;
  onClearAll: () => void;
  onRefreshPrices: () => void;
}) {
  return (
    <div className="mt-4 space-y-3">
      {sources.map((s) => (
        <div
          key={s.owner}
          className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface-muted)] px-4 py-3 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <OwnerChip owner={s.owner} />
            <Chip tone="neutral">Book loaded</Chip>
            <span className="text-xs text-[var(--color-muted)]">
              {formatDateTime(s.importedAt)}
            </span>
          </div>
          <p className="mt-2 font-medium">Last upload: {s.sourceFileName}</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-[var(--color-muted)]">History rows</dt>
              <dd className="font-semibold tabular">{s.historyRows ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Last upload</dt>
              <dd className="font-semibold tabular">
                {s.lastBatchAdded ?? "—"} new · {s.lastBatchSkipped ?? "—"} skipped
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Open positions</dt>
              <dd className="font-semibold tabular">{s.openCount}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Open cost</dt>
              <dd className="font-semibold tabular">
                {gbp(s.summary.totalHeldCost, 0)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[var(--color-muted)]">Realised gain / loss</dt>
              <dd>
                <Money value={s.summary.totalRealizedPnl} size="sm" signed />
              </dd>
            </div>
          </dl>
          {isDemo ? null : (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 -ml-3 text-[var(--color-negative)] hover:text-[var(--color-negative)]"
              onClick={() => onClearOwner(s.owner)}
            >
              Remove {s.owner}’s history
            </Button>
          )}
        </div>
      ))}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Link to="/">
          <Button size="sm" className="w-full sm:w-auto">
            Open home
          </Button>
        </Link>
        <Link to="/markets">
          <Button variant="secondary" size="sm" className="w-full sm:w-auto">
            Open investments
          </Button>
        </Link>
        {isDemo ? null : (
          <Button
            variant="secondary"
            size="sm"
            onClick={onRefreshPrices}
            disabled={pricing}
          >
            {pricing ? "Refreshing…" : "Refresh prices"}
          </Button>
        )}
        {isDemo ? null : (
          <Button
            variant="ghost"
            size="sm"
            className="text-[var(--color-negative)] hover:text-[var(--color-negative)]"
            onClick={onClearAll}
          >
            Clear all history
          </Button>
        )}
      </div>
      {totalMarketValue != null ? (
        <p className="text-xs text-[var(--color-muted)]">
          Household market value {gbp(totalMarketValue, 0)}
          {totalUnrealised != null ? (
            <>
              {" "}
              · unrealised <Money value={totalUnrealised} size="sm" signed />
            </>
          ) : null}
        </p>
      ) : null}
      {priceErrors.length > 0 ? (
        <p className="text-xs text-[var(--color-warn)]">
          Prices: {priceErrors.slice(0, 2).join(" · ")}
        </p>
      ) : null}
    </div>
  );
}
