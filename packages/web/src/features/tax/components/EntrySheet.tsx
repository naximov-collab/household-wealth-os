/** Edit, add or delete one tax entry. */

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import {
  currentDate,
  expenseCategoriesFor,
  taxEntryId,
  type TaxEntry,
  type TaxTrackerSettings,
} from "@investment-tracker/core";
import { loadTaxFile } from "@/features/tax/lib/taxFiles";
import { taxYearOfDate } from "@/features/tax/lib/taxYear";
import { Field, FormActions, FormGrid, inputClass, moneyInputProps, selectClass } from "@/shared/FormFields";
import { Button, FilterBar, FilterPill } from "@/shared/ui";

export function blankEntry(settings: TaxTrackerSettings): TaxEntry {
  const date = currentDate();
  return {
    id: "",
    year: taxYearOfDate(date),
    date,
    stream: settings.streams[0]?.name ?? "",
    kind: "expense",
    category: "",
    description: "",
    amount: 0,
    source: "",
    by: "hand",
  };
}

export function EntrySheet({
  entry,
  settings,
  onClose,
  onSave,
  onDelete,
}: {
  entry: TaxEntry;
  settings: TaxTrackerSettings;
  onClose: () => void;
  onSave: (e: TaxEntry) => void;
  onDelete?: () => void;
}) {
  const titleId = useId();
  const [draft, setDraft] = useState<TaxEntry>(entry);
  const [amount, setAmount] = useState(entry.amount ? String(entry.amount) : "");
  const isNew = !entry.id;
  const [original, setOriginal] = useState<{ url: string; type: string; name: string } | "loading" | "failed" | null>(null);
  useEffect(() => () => {
    if (original && typeof original === "object") URL.revokeObjectURL(original.url);
  }, [original]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const categories =
    draft.kind === "income" ? settings.categories.income : expenseCategoriesFor(settings, draft.stream);
  const amt = Number(amount.replace(/[£,\s]/g, ""));
  const ok = draft.stream && draft.category && draft.description.trim() && Number.isFinite(amt) && amt !== 0 && /^\d{4}-\d{2}-\d{2}$/.test(draft.date);

  function save() {
    if (!ok) return;
    const fields = { ...draft, amount: amt, description: draft.description.trim(), year: taxYearOfDate(draft.date) };
    onSave({ ...fields, id: fields.id || taxEntryId(fields, new Date().toISOString()), addedAt: fields.addedAt ?? new Date().toISOString() });
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-ink)]/30 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-[16px] font-semibold tracking-tight text-[var(--color-ink)]">
          {isNew ? "Add an entry" : "Edit entry"}
        </h2>
        <div className="mt-4 grid gap-3">
          <FilterBar>
            <FilterPill active={draft.kind === "income"} onClick={() => setDraft({ ...draft, kind: "income", category: "" })}>
              Income
            </FilterPill>
            <FilterPill active={draft.kind === "expense"} onClick={() => setDraft({ ...draft, kind: "expense", category: "" })}>
              Expense
            </FilterPill>
          </FilterBar>
          <FormGrid>
            <Field label="Stream" required>
              <select className={selectClass} value={draft.stream} onChange={(e) => setDraft({ ...draft, stream: e.target.value })}>
                {settings.streams.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Category" required>
              <select className={selectClass} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                <option value="">Choose…</option>
                {[...new Set([...categories, ...(draft.category ? [draft.category] : [])])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount £" required hint="Negative for a credit or refund">
              <input {...moneyInputProps} type="text" inputMode="text" className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Date" required>
              <input type="date" className={inputClass} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </Field>
          </FormGrid>
          <Field label="What it was" required>
            <input className={inputClass} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </Field>
          <Field label="Where the figure came from">
            <input
              className={inputClass}
              value={draft.source}
              placeholder="Receipt, statement, order number"
              onChange={(e) => setDraft({ ...draft, source: e.target.value })}
            />
          </Field>
          {draft.check ? <p className="text-xs text-[var(--color-warn)]">Needs a check ({draft.check}). Saving accepts it.</p> : null}
          {entry.fileId && !original ? (
            <button
              type="button"
              className="justify-self-start text-sm font-medium text-[var(--color-accent)] underline"
              onClick={() => {
                setOriginal("loading");
                loadTaxFile(entry.fileId!).then(setOriginal, () => setOriginal("failed"));
              }}
            >
              Show the original
            </button>
          ) : null}
          {original === "loading" ? <p className="text-xs text-[var(--color-muted)]">Opening…</p> : null}
          {original === "failed" ? <p className="text-xs text-[var(--color-negative)]">Couldn't open the original.</p> : null}
          {original && typeof original === "object" ? (
            original.type.startsWith("image/") ? (
              <img src={original.url} alt={`Original: ${original.name}`} className="max-h-[60dvh] w-full rounded-[var(--radius-md)] border border-[var(--color-line)] object-contain" />
            ) : (
              <a href={original.url} download={original.name} className="justify-self-start text-sm font-medium text-[var(--color-accent)] underline">
                Save or view {original.name}
              </a>
            )
          ) : null}
        </div>
        <FormActions sticky>
          {onDelete ? (
            <Button variant="ghost" className="sm:mr-auto" onClick={onDelete}>
              Delete
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!ok}>
            {isNew ? "Add" : "Save"}
          </Button>
        </FormActions>
      </div>
    </div>,
    document.body,
  );
}
