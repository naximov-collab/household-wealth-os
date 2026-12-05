import { useMemo, useRef, useState } from "react";
import { OwnerChip } from "@/shared/OwnerChip";
import {
  CaptureBookSources,
  CaptureHistoryPanel,
} from "@/features/markets/components/CaptureBookPanels";
import { PadAttentionCard } from "@/features/markets/components/PadLotsPanel";
import { Field, FormActions, textareaClass } from "@/shared/FormFields";
import {
  Button,
  Card,
  CardHeader,
  FilterBar,
  FilterPill,
  InfoTip,
  PageHeader,
} from "@/shared/ui";
import { cn } from "@/shared/format";
import {
  historyStats,
  importHistoryFileJson,
} from "@/features/markets/lib/historyStore";
import {
  checkHlCsvUpload,
  type HlUploadCheck,
} from "@/features/markets/lib/hlUploadGuard";
import { OWNERS, type OwnerTag } from "@/features/markets/lib/portfolioTypes";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";

const THESIS_OPTIONS = [
  ["intact", "Intact"],
  ["weakening", "Weakening"],
  ["broken", "Broken"],
] as const;

export function CapturePage() {
  const {
    snapshot,
    importing,
    pricing,
    error,
    validationIssues,
    priceErrors,
    lastSyncError,
    lastIncremental,
    importFile,
    clear,
    clearOwner,
    refreshPrices,
    totalMarketValue,
    totalUnrealised,
    openHoldings,
  } = usePortfolio();
  const { isDemo } = useAppMode();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [owner, setOwner] = useState<OwnerTag>("Alex");
  const [mode, setMode] = useState<"incremental" | "replace">("incremental");
  const [note, setNote] = useState("");
  const [thesis, setThesis] = useState<"intact" | "weakening" | "broken">(
    "intact",
  );
  const [saved, setSaved] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [histTick, setHistTick] = useState(0);
  const [pending, setPending] = useState<{
    file: File;
    check: HlUploadCheck;
    accountChoice: "ISA" | "SIPP" | null;
    ownerChoice: OwnerTag;
  } | null>(null);

  const stats = useMemo(
    () => (isDemo ? [] : historyStats()),
    [isDemo, snapshot, histTick, lastIncremental],
  );

  async function runImport(
    file: File,
    who: OwnerTag,
    opts?: { csvAccount?: "ISA" | "SIPP"; notes?: string[] },
  ) {
    await importFile(file, who, mode, opts);
    setHistTick((n) => n + 1);
  }

  async function onFiles(files: FileList | null) {
    if (isDemo) return;
    const file = files?.[0];
    if (!file) return;
    if (inputRef.current) inputRef.current.value = "";
    if (file.name.toLowerCase().endsWith(".csv")) {
      const check = checkHlCsvUpload(await file.text(), owner);
      if (check.needsConfirm) {
        setPending({
          file,
          check,
          accountChoice: check.confidentAccount ? check.account : null,
          ownerChoice: check.ownerClash && check.fileOwner ? check.fileOwner : owner,
        });
        return;
      }
    }
    setPending(null);
    await runImport(file, owner);
  }

  async function confirmPending() {
    if (!pending) return;
    const account = pending.check.confidentAccount
      ? undefined
      : pending.accountChoice ?? undefined;
    if (!pending.check.confidentAccount && !account) return;
    const who = pending.ownerChoice;
    const notes: string[] = [];
    if (pending.check.ownerClash && pending.check.clientName) {
      const client = pending.check.clientNumber
        ? `${pending.check.clientName} (client ${pending.check.clientNumber})`
        : pending.check.clientName;
      notes.push(
        who === pending.check.fileOwner
          ? `The file is for ${client}, so these rows were added to ${who}'s history.`
          : `The file is for ${client}. You chose to add it to ${who}'s history anyway.`,
      );
    }
    const file = pending.file;
    setOwner(who);
    setPending(null);
    await runImport(file, who, { csvAccount: account, notes });
  }

  async function onHistoryJson(files: FileList | null) {
    if (isDemo) return;
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importHistoryFileJson(JSON.parse(text));
      setHistTick((n) => n + 1);
      alert(
        "History restored. Upload any Excel or CSV export and the book rebuilds from the restored history.",
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  function onRefreshPrices() {
    void (async () => {
      const result = await refreshPrices();
      showToast({
        title: result.title,
        detail: result.detail,
        tone: result.ok
          ? result.errors.length > 0
            ? "warn"
            : "success"
          : "error",
        durationMs: result.ok ? 4500 : 7000,
      });
    })();
  }

  const validationErrors = validationIssues.filter(
    (i) => i.severity === "error",
  );
  const validationWarnings = validationIssues.filter(
    (i) => i.severity === "warning",
  );

  return (
    <div>
      <PageHeader
        title="Capture"
        subtitle="Import Hargreaves Lansdown exports and jot down why you hold each position."
      />

      <div className="mx-auto max-w-lg space-y-4">
        {isDemo ? (
          <p className="rounded-[var(--radius-md)] border border-[var(--color-warn)]/25 bg-[var(--color-wash-warn)] px-4 py-3 text-sm text-[var(--color-ink)]">
            Switch to Live to import files or change history.
          </p>
        ) : null}
        <Card>
          <CardHeader
            title="Whose export is this?"
            meta="Tags every ISA and SIPP line with the owner"
          />
          <div role="group" aria-label="Export owner">
            <FilterBar>
              {OWNERS.map((o) => (
                <FilterPill key={o} active={owner === o} onClick={() => setOwner(o)}>
                  {o}
                </FilterPill>
              ))}
            </FilterBar>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--color-muted)]">
            Upload <strong>{owner}</strong>’s Hargreaves Lansdown file next. New
            transactions join their history; lines already seen are skipped.
            ISA <InfoTip term="isa" /> and SIPP <InfoTip term="sipp" /> lines
            are kept apart.
          </p>
        </Card>

        <Card>
          <CardHeader title="Upload mode" meta="Incremental is the default" />
          <div role="group" aria-label="Upload mode">
            <FilterBar>
              <FilterPill
                active={mode === "incremental"}
                onClick={() => setMode("incremental")}
              >
                Incremental
              </FilterPill>
              <FilterPill
                active={mode === "replace"}
                onClick={() => setMode("replace")}
              >
                Full replace
              </FilterPill>
            </FilterBar>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--color-muted)]">
            {mode === "incremental"
              ? "The day-to-day choice: upload a recent activity export or a longer history. Rows already stored are ignored."
              : "Clears this person’s stored history first, then loads the file as the complete record. Use only for a full rebuild."}
          </p>
        </Card>

        <Card>
          <CardHeader
            title="Import Hargreaves Lansdown export"
            meta={
              mode === "incremental"
                ? `${owner} · adds to stored history`
                : `${owner} · replaces stored history`
            }
          />
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (isDemo) return;
              void onFiles(e.dataTransfer.files);
            }}
            className={cn(
              "flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed px-4 py-10 text-center transition-colors",
              isDemo
                ? "cursor-not-allowed border-[var(--color-line-strong)] bg-[var(--color-surface-muted)] opacity-60"
                : dragOver
                  ? "cursor-pointer border-[var(--color-accent)] bg-[var(--color-wash-accent)] ring-2 ring-[var(--color-accent)]/20"
                  : "cursor-pointer border-[var(--color-line-strong)] bg-[var(--color-surface-muted)] hover:border-[var(--color-accent)]/50",
            )}
          >
            <span className="text-sm font-semibold text-[var(--color-ink)]">
              {isDemo
                ? "Import is off in Demo"
                : importing
                  ? `Merging ${owner}’s rows…`
                  : pricing
                    ? "Fetching prices…"
                    : `Tap or drop ${owner}’s Excel or CSV`}
            </span>
            <span className="mt-1 max-w-xs text-xs text-[var(--color-muted)]">
              Hargreaves Lansdown Excel workbooks and Portfolio Summary CSVs both
              work. The file is checked, then merged into{" "}
              <OwnerChip owner={owner} className="align-middle" /> history.
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              disabled={importing || isDemo}
              onChange={(e) => void onFiles(e.target.files)}
            />
          </label>

          {pending ? (
            <div
              role="region"
              aria-label="Confirm this import"
              className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-warn)]/30 bg-[var(--color-wash-warn)] px-3 py-3"
            >
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                Check this file before it is added
              </p>
              {pending.check.ownerClash ? (
                <p className="mt-1 text-sm text-[var(--color-ink)]">
                  The file is for{" "}
                  <strong>
                    {pending.check.clientName}
                    {pending.check.clientNumber
                      ? ` (client ${pending.check.clientNumber})`
                      : ""}
                  </strong>
                  , and <strong>{owner}</strong> is selected. Adding it as{" "}
                  {owner} would mix the two histories.
                </p>
              ) : null}
              {!pending.check.confidentAccount ? (
                <p className="mt-1 text-sm text-[var(--color-ink)]">
                  This export does not say whether it is the ISA or the SIPP.
                  Choose the account. It will not be assumed to be the ISA.
                </p>
              ) : (
                <p className="mt-1 text-xs text-[var(--color-muted)]">
                  Account on the file: {pending.check.account}.
                </p>
              )}
              {pending.check.ownerClash ? (
                <div className="mt-3" role="group" aria-label="Who this file belongs to">
                  <FilterBar>
                    {(pending.check.fileOwner
                      ? [pending.check.fileOwner, owner]
                      : OWNERS
                    )
                      .filter((o, i, all) => all.indexOf(o) === i)
                      .map((o) => (
                        <FilterPill
                          key={o}
                          active={pending.ownerChoice === o}
                          onClick={() =>
                            setPending({ ...pending, ownerChoice: o })
                          }
                        >
                          {o === pending.check.fileOwner ? `${o} (on the file)` : o}
                        </FilterPill>
                      ))}
                  </FilterBar>
                </div>
              ) : null}
              {!pending.check.confidentAccount ? (
                <div className="mt-3" role="group" aria-label="Account for these rows">
                  <FilterBar>
                    {(["ISA", "SIPP"] as const).map((a) => (
                      <FilterPill
                        key={a}
                        active={pending.accountChoice === a}
                        onClick={() =>
                          setPending({ ...pending, accountChoice: a })
                        }
                      >
                        {a}
                      </FilterPill>
                    ))}
                  </FilterBar>
                </div>
              ) : null}
              <FormActions className="mt-3">
                <Button variant="secondary" onClick={() => setPending(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => void confirmPending()}
                  disabled={
                    !pending.check.confidentAccount && pending.accountChoice == null
                  }
                >
                  Add these rows
                </Button>
              </FormActions>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-negative)]/20 bg-[var(--color-wash-negative)] px-3 py-3"
            >
              <p className="text-sm font-semibold text-[var(--color-negative)]">
                Could not import that file
              </p>
              <p className="mt-1 text-sm text-[var(--color-ink)]">{error}</p>
            </div>
          ) : null}

          {validationErrors.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--color-negative)]">
              {validationErrors.map((i) => (
                <li
                  key={`${i.code}-${i.message}`}
                  className="rounded-[var(--radius-sm)] bg-[var(--color-negative-soft)] px-2 py-1.5"
                >
                  {i.message}
                </li>
              ))}
            </ul>
          ) : null}

          {lastSyncError ? (
            <p className="mt-2 text-xs text-[var(--color-warn)]">
              Could not sync to the cloud: {lastSyncError}. Everything is still
              saved on this device.
            </p>
          ) : null}

          {lastIncremental ? (
            <div
              role="status"
              className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-accent)]/20 bg-[var(--color-wash-accent)] px-3 py-3 text-sm text-[var(--color-ink)]"
            >
              <p className="font-semibold">
                {lastIncremental.owner}: history updated
              </p>
              <p className="mt-1 text-xs leading-relaxed">
                {lastIncremental.added} new · {lastIncremental.skipped} already
                in history · {lastIncremental.historyTotal} rows stored in total
              </p>
            </div>
          ) : null}

          <CaptureHistoryPanel
            stats={stats}
            isDemo={isDemo}
            onRestoreJson={(files) => void onHistoryJson(files)}
          />

          {snapshot?.sources && snapshot.sources.length > 0 ? (
            <CaptureBookSources
              sources={snapshot.sources}
              isDemo={isDemo}
              pricing={pricing}
              totalMarketValue={totalMarketValue}
              totalUnrealised={totalUnrealised}
              priceErrors={priceErrors}
              onClearOwner={(o) => {
                clearOwner(o);
                setHistTick((n) => n + 1);
              }}
              onClearAll={clear}
              onRefreshPrices={onRefreshPrices}
            />
          ) : null}
        </Card>

        {validationWarnings.length > 0 ? (
          <Card>
            <CardHeader
              title="Import notes"
              meta={`${validationWarnings.length} note${
                validationWarnings.length === 1 ? "" : "s"
              } from the last import`}
            />
            <ul className="max-h-56 space-y-2 overflow-y-auto text-xs">
              {validationWarnings.slice(0, 25).map((i) => (
                <li
                  key={`${i.code}-${i.message}`}
                  className="rounded-[var(--radius-sm)] bg-[var(--color-warn-soft)] px-2 py-1.5 text-[var(--color-ink)]"
                >
                  {i.message}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardHeader title="Quick note" meta="Kept until you close this tab" />
          <Field label="Note" hint="Not saved to the household yet">
            <textarea
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setSaved(false);
              }}
              rows={4}
              placeholder="What changed? Is the thesis at risk? Why wait?"
              className={textareaClass}
            />
          </Field>
          <FormActions
            note={
              saved ? (
                <span
                  role="status"
                  className="font-medium text-[var(--color-positive)]"
                >
                  Note saved for this session.
                </span>
              ) : undefined
            }
          >
            <Button onClick={() => setSaved(true)}>Save note</Button>
          </FormActions>
        </Card>

        <Card>
          <CardHeader
            title="Thesis status"
            meta="Intact · weakening · broken"
            info={<InfoTip term="thesis" />}
          />
          <div role="group" aria-label="Thesis status">
            <FilterBar>
              {THESIS_OPTIONS.map(([id, label]) => (
                <FilterPill
                  key={id}
                  active={thesis === id}
                  onClick={() => setThesis(id)}
                >
                  {label}
                </FilterPill>
              ))}
            </FilterBar>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent purchases (30-day clock)"
            meta="Each purchase has its own clock · oldest sold first · a reminder, not a work rule"
            info={<InfoTip term="pad" />}
          />
          {openHoldings.length > 0 ? (
            <PadAttentionCard holdings={openHoldings} />
          ) : (
            <div className="rounded-[var(--radius-md)] bg-[var(--color-wash-warn)] px-4 py-3 text-sm text-[var(--color-ink)]">
              No holdings yet. Import an export above to see which purchases
              are still inside the 30-day window.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
