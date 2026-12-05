/**
 * One place to drop receipts, statements or a typed line. Each is read, the
 * confident lines are filed at once (with Undo), the rest wait in Check these.
 */

import { useRef, useState } from "react";
import { currentDate, type TaxEntry, type TaxTrackerSettings } from "@investment-tracker/core";
import { linesToEntries, prepareFile, readPrepared, readerContext, type Prepared } from "@/features/tax/lib/taxReader";
import { storeTaxFile } from "@/features/tax/lib/taxFiles";
import { textareaClass } from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";
import { cn, formatDate, gbpPrecise } from "@/shared/format";

type Job = { id: number; name: string; state: "reading" | "done" | "failed"; note?: string };
type Batch = { id: number; name: string; ids: string[]; lines: TaxEntry[] };

/** Filed lines listed under a drop; a long statement shows the first few. */
const SHOW_LINES = 6;
const ACCEPT ="image/*,application/pdf,.pdf,.csv,.txt,.xlsx,.xls";

export function DropBox({
  settings,
  entries,
  onAdd,
  onUndo,
}: {
  settings: TaxTrackerSettings;
  entries: TaxEntry[];
  onAdd: (e: TaxEntry[]) => void;
  onUndo: (ids: string[]) => void;
}) {
  const [text, setText] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  // The book as of the last render, plus anything filed since, so a second drop sees the first.
  const known = useRef<TaxEntry[]>(entries);
  known.current = entries;

  const busy = jobs.some((j) => j.state === "reading");

  async function run(name: string, prepare: () => Promise<Prepared>) {
    const id = ++seq.current;
    const set = (patch: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));
    setJobs((js) => [{ id, name, state: "reading" as const }, ...js].slice(0, 8));
    try {
      const p = await prepare();
      let fileId: string | undefined;
      let notKept: string | null = null;
      if (p.keep) {
        try {
          const stored = await storeTaxFile(p.keep.bytes, p.name ?? name, p.keep.type);
          fileId = stored.id;
          const already = known.current.filter((e) => e.fileId === stored.id);
          if (stored.existed && already.length) {
            set({ state: "done", note: `Already added${stored.addedAt ? ` on ${formatDate(stored.addedAt)}` : ""}: ${already.length} ${already.length === 1 ? "line" : "lines"}.` });
            return;
          }
        } catch (e) {
          // Keeping the original is a nice-to-have; the figures still get filed.
          notKept = `original not kept (${e instanceof Error ? e.message : "couldn't keep a copy"})`;
        }
      }
      const res = await readPrepared(p, readerContext(settings, known.current, currentDate()));
      const fresh = linesToEntries(res.items, known.current, fileId, settings.years.map((y) => y.id));
      known.current = [...known.current, ...fresh];
      if (fresh.length) onAdd(fresh);
      const waiting = fresh.filter((e) => e.check).length;
      const filed = fresh.length - waiting;
      if (fresh.length) setBatches((bs) => [{ id, name, ids: fresh.map((e) => e.id), lines: fresh }, ...bs].slice(0, 10));
      const summary =
        [filed ? `${filed} filed` : null, waiting ? `${waiting} to check` : null].filter(Boolean).join(" · ") +
        (filed ? ` · ${gbpPrecise(fresh.filter((e) => !e.check).reduce((a, e) => a + (e.kind === "income" ? e.amount : -e.amount), 0))} net` : "");
      set({
        state: "done",
        note: [summary || (res.note ? null : "Nothing to file found"), res.note, notKept].filter(Boolean).join(" · "),
      });
    } catch (e) {
      set({ state: "failed", note: e instanceof Error ? e.message : "Couldn't read that." });
    }
  }

  async function files(list: FileList | File[]) {
    for (const f of [...list]) await run(f.name, () => prepareFile(f));
  }

  async function sendText() {
    const t = text.trim();
    if (!t) return;
    setText("");
    await run(t.length > 40 ? `${t.slice(0, 40)}…` : t, async () => ({ kind: "text", text: t }));
  }

  return (
    <Card className="mb-4">
      <CardHeader title="Add income or expenses" meta="Drop it in; it files itself" />
      <div
        data-testid="tax-drop"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) void files(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-[var(--radius-md)] border border-dashed p-3 transition-colors",
          over ? "border-[var(--color-accent)] bg-[var(--color-accent)]/5" : "border-[var(--color-line-strong)]",
        )}
      >
        <textarea
          className={cn(textareaClass, "min-h-[4.5rem]")}
          value={text}
          aria-label="Type or dictate an income or expense"
          placeholder={'Type or dictate, e.g. "Annex cleaning £45 yesterday"'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void sendText();
          }}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => void sendText()} disabled={!text.trim()}>
            File it
          </Button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            data-testid="tax-file-input"
            onChange={(e) => {
              if (e.target.files?.length) void files(e.target.files);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
            Add receipts or statements
          </Button>
          <span className="text-xs text-[var(--color-muted)]">Photos, PDFs, CSV or spreadsheets; or drop them here</span>
        </div>
      </div>

      {jobs.length ? (
        <ul className="mt-3 space-y-1.5 text-sm" aria-live="polite">
          {jobs.map((j) => {
            const batch = batches.find((b) => b.id === j.id);
            return (
              <li key={j.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="max-w-[60%] truncate font-medium text-[var(--color-ink)]">{j.name}</span>
                <span
                  className={cn(
                    "text-xs",
                    j.state === "failed" ? "text-[var(--color-negative)]" : "text-[var(--color-muted)]",
                  )}
                >
                  {j.state === "reading" ? "Reading…" : j.note}
                </span>
                {batch && batch.ids.length ? (
                  <button
                    type="button"
                    className="ml-auto text-xs font-medium text-[var(--color-accent)] underline"
                    onClick={() => {
                      onUndo(batch.ids);
                      setBatches((bs) => bs.filter((b) => b.id !== batch.id));
                      setJobs((js) => js.map((x) => (x.id === j.id ? { ...x, note: "Undone" } : x)));
                    }}
                  >
                    Undo
                  </button>
                ) : null}
                {batch && batch.lines.length ? (
                  <ul className="basis-full space-y-0.5 pl-3 text-xs text-[var(--color-muted)]">
                    {batch.lines.slice(0, batch.lines.length > SHOW_LINES + 1 ? SHOW_LINES : undefined).map((e) => (
                      <li key={e.id} className="flex gap-2">
                        <span className="tabular-nums">{formatDate(e.date)}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {e.stream || "No stream"} · {e.category || "No category"}
                          {e.check ? " · to check" : ""}
                        </span>
                        <span className="tabular-nums text-[var(--color-ink)]">
                          {(e.kind === "income") === e.amount >= 0 ? "+" : "−"}
                          {gbpPrecise(Math.abs(e.amount))}
                        </span>
                      </li>
                    ))}
                    {batch.lines.length > SHOW_LINES + 1 ? (
                      <li>and {batch.lines.length - SHOW_LINES} more, under each stream below</li>
                    ) : null}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {busy ? <p className="mt-2 text-xs text-[var(--color-muted)]">Reading takes a few seconds a file, and a minute or so for a long statement. You can keep adding.</p> : null}
    </Card>
  );
}
