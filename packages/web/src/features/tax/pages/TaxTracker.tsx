/**
 * Tax › Tracker: income and expenses per stream, and the tax each person
 * should set aside so far. Settings and entries in one synced bag.
 */

import { useMemo, useRef, useState } from "react";
import { readTrackerExport, taxSoFar, type TaxEntry } from "@investment-tracker/core";
import { EntrySheet, blankEntry } from "@/features/tax/components/EntrySheet";
import { taxYearOfDate } from "@/features/tax/lib/taxYear";
import { CheckCard } from "@/features/tax/components/CheckCard";
import { DropBox } from "@/features/tax/components/DropBox";
import { EvidenceCard } from "@/features/tax/components/EvidenceCard";
import { SetAsideCard } from "@/features/tax/components/SetAsideCard";
import { StreamsCard } from "@/features/tax/components/StreamsCard";
import { TrackerSettings } from "@/features/tax/components/TrackerSettings";
import { useTaxTracker } from "@/features/tax/state/useTaxTracker";
import { useToast } from "@/features/settings/state/ToastContext";
import { currentDate } from "@investment-tracker/core";
import { checkboxClass, inputClass } from "@/shared/FormFields";
import { Button, Card, CardHeader, Chip, Disclaimer, EmptyState, FilterBar, FilterPill, PageHeader } from "@/shared/ui";
import { SectionTabs } from "@/shell/SectionTabs";

function ImportButton({ onFile, label }: { onFile: (f: File) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        data-testid="tax-import-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      <Button variant="secondary" size="sm" onClick={() => ref.current?.click()}>
        {label}
      </Button>
    </>
  );
}

export function TaxTrackerPage() {
  const { book, readOnly, addEntries, saveEntry, removeEntries, saveSettings, importBook } = useTaxTracker();
  const { showToast } = useToast();
  const { settings, entries } = book;
  const thisYear = taxYearOfDate(currentDate());
  const [yearId, setYearId] = useState(() =>
    settings.years.some((y) => y.id === thisYear) ? thisYear : (settings.years[0]?.id ?? thisYear),
  );
  const [open, setOpen] = useState<TaxEntry | null>(null);
  const [newNeed, setNewNeed] = useState("");

  const result = useMemo(() => taxSoFar(entries, settings, yearId), [entries, settings, yearId]);
  const yearEntries = useMemo(() => entries.filter((e) => e.year === yearId && !e.check), [entries, yearId]);
  const waiting = useMemo(() => entries.filter((e) => e.check), [entries]);
  /** Set-up years, plus any year an accepted entry falls in, so nothing filed is out of sight. */
  const years = useMemo(() => {
    const ids = new Set(settings.years.map((y) => y.id));
    const extra = [...new Set(entries.filter((e) => !e.check && !ids.has(e.year)).map((e) => e.year))].sort().reverse();
    return [...settings.years.map((y) => ({ id: y.id, label: y.label })), ...extra.map((id) => ({ id, label: `${id} (not set up)` }))];
  }, [settings.years, entries]);

  /** Saves without the check flag: a person has now looked at it. */
  const confirm = (e: TaxEntry) => {
    const { check: _seen, ...rest } = e;
    saveEntry(rest);
  };

  async function importFile(f: File) {
    try {
      const imp = readTrackerExport(JSON.parse(await f.text()));
      if (!imp) return showToast({ title: "That file isn't a tax tracker export.", tone: "error" });
      const added = importBook(imp.settings, imp.entries);
      if (!imp.settings.years.some((y) => y.id === yearId)) setYearId(imp.settings.years[0]?.id ?? yearId);
      showToast({ title: `Brought over the settings and ${added} new ${added === 1 ? "entry" : "entries"}${imp.skipped ? ` (${imp.skipped} unreadable lines skipped)` : ""}.`, tone: "success" });
    } catch {
      showToast({ title: "Couldn't read that file.", tone: "error" });
    }
  }

  const empty = settings.streams.length === 0;

  return (
    <div>
      <PageHeader
        title="Tax"
        subtitle="Income and expenses for each property and self-employment, and the tax to set aside so far."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="accent">Tax year {yearId}</Chip>
            <Disclaimer variant="chip" />
          </div>
        }
      />
      <SectionTabs section="tax" />

      {empty ? (
        <EmptyState
          title="No tracker yet"
          description="Bring over the earlier tax tracker: choose its Export JSON file (tax-tracker-data.json). Settings and entries come across as they were."
          action={readOnly ? undefined : <ImportButton label="Choose the tracker file" onFile={importFile} />}
        />
      ) : (
        <>
          {years.length > 1 ? (
            <div className="mb-3">
              <FilterBar>
                {years.map((y) => (
                  <FilterPill key={y.id} active={y.id === yearId} onClick={() => setYearId(y.id)}>
                    {y.label}
                  </FilterPill>
                ))}
              </FilterBar>
            </div>
          ) : null}

          {readOnly ? null : (
            <DropBox settings={settings} entries={entries} onAdd={addEntries} onUndo={removeEntries} />
          )}
          <CheckCard
            waiting={waiting}
            readOnly={readOnly}
            onAccept={confirm}
            onFix={setOpen}
            onRemove={(e) => removeEntries([e.id])}
          />
          <SetAsideCard result={result} />
          <StreamsCard
            totals={result.streams}
            entries={yearEntries}
            readOnly={readOnly}
            onOpen={setOpen}
            onAdd={() => setOpen(blankEntry(settings))}
          />
          <EvidenceCard
            yearLabel={yearId}
            entries={yearEntries}
            waiting={waiting.filter((e) => e.year === yearId)}
            settings={settings}
            figures={result}
          />

          <Card className="mb-4">
            <CardHeader title="Still needed to make the figures exact" />
            <ul className="space-y-2">
              {settings.stillNeeded.map((n) => (
                <li key={n.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className={`mt-0.5 ${checkboxClass}`}
                    checked={n.done}
                    disabled={readOnly}
                    aria-label={n.text}
                    onChange={() =>
                      saveSettings({ ...settings, stillNeeded: settings.stillNeeded.map((x) => (x.id === n.id ? { ...x, done: !x.done } : x)) })
                    }
                  />
                  <span className={n.done ? "text-[var(--color-muted)] line-through" : "text-[var(--color-ink)]"}>{n.text}</span>
                </li>
              ))}
            </ul>
            {readOnly ? null : (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const text = newNeed.trim();
                  if (!text) return;
                  saveSettings({ ...settings, stillNeeded: [...settings.stillNeeded, { id: `need-${Date.now()}`, text, done: false }] });
                  setNewNeed("");
                }}
              >
                <input className={inputClass} value={newNeed} placeholder="Add something to find" onChange={(e) => setNewNeed(e.target.value)} />
                <Button type="submit" variant="secondary" size="sm">
                  Add
                </Button>
              </form>
            )}
          </Card>

          <details className="mb-4">
            <summary className="cursor-pointer py-2 text-sm font-semibold text-[var(--color-ink)]">Settings</summary>
            <TrackerSettings key={yearId} settings={settings} yearId={yearId} readOnly={readOnly} onChange={saveSettings} />
          </details>
        </>
      )}

      {open ? (
        <EntrySheet
          entry={open}
          settings={settings}
          onClose={() => setOpen(null)}
          onSave={(e) => {
            confirm(e);
            setOpen(null);
          }}
          onDelete={
            open.id
              ? () => {
                  removeEntries([open.id]);
                  setOpen(null);
                  showToast({ title: "Entry deleted." });
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
