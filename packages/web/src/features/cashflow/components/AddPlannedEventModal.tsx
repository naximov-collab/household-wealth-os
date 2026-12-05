import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import {
  isEditableForecastItem,
  monthLabel,
  newCashflowItemId,
  type CashflowItem,
  type CashflowKind,
  currentDate,
} from "@investment-tracker/core";
import {
  emptyCashflowForm,
  formToItem,
  notesWithPlannedDate,
  plannedItemDateInMonth,
  plannedModalCadence,
  plannedNoteBody,
  type CashflowFormState,
} from "@/features/cashflow/lib/cashflowForm";
import {
  Field,
  FormActions,
  FormGrid,
  inputClass,
  moneyInputProps,
  selectClass,
} from "@/shared/FormFields";
import { Button, FilterBar, FilterPill } from "@/shared/ui";

function kindForItem(item: CashflowItem): CashflowKind {
  return item.kind === "income" ? "income" : "bill";
}

export function AddPlannedEventModal({
  date,
  readOnly,
  editItem,
  onClose,
  onSave,
  onDelete,
}: {
  date: string;
  readOnly: boolean;
  /** When set, modal edits an existing forecast line from `date`'s month. */
  editItem?: CashflowItem | null;
  onClose: () => void;
  onSave: (item: ReturnType<typeof formToItem>, date: string) => void;
  onDelete?: () => void;
}) {
  const titleId = useId();
  const editing = editItem != null && isEditableForecastItem(editItem);
  const editMonth = date.slice(0, 7);

  const [kind, setKind] = useState<CashflowKind>(() =>
    editing ? kindForItem(editItem!) : "bill",
  );
  const [label, setLabel] = useState(() => (editing ? editItem!.label : ""));
  const [amount, setAmount] = useState(() =>
    editing ? String(editItem!.amount) : "",
  );
  const [when, setWhen] = useState(() =>
    editing ? plannedItemDateInMonth(editItem!, editMonth) : date || currentDate(),
  );
  const [note, setNote] = useState(() =>
    editing ? plannedNoteBody(editItem!.notes) : "",
  );
  const [repeat, setRepeat] = useState<CashflowFormState["scheduledCadence"]>(
    () => (editing ? plannedModalCadence(editItem!) : "once"),
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const amt = Number(amount);
  const canSave =
    !readOnly && label.trim().length > 0 && amt > 0 && /^\d{4}-\d{2}-\d{2}$/.test(when);

  function submit() {
    if (!canSave) return;
    const repeating = repeat === "annual" || repeat === "monthly";
    const form = emptyCashflowForm(kind, "scheduled");
    const id = editing ? editItem!.id : newCashflowItemId();
    onSave(
      formToItem(
        {
          ...form,
          label: label.trim(),
          kind,
          amount: amt,
          timing: "scheduled",
          scheduledCadence: repeat,
          whenMonth: when.slice(0, 7),
          annualMonth: Number(when.slice(5, 7)),
          notes: notesWithPlannedDate(when, note, repeating),
        },
        id,
      ),
      when,
    );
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
        <h2
          id={titleId}
          className="text-[16px] font-semibold tracking-tight text-[var(--color-ink)]"
        >
          {editing ? "Edit plan item" : "Add to plan"}
        </h2>
        <p className="mt-0.5 text-[12px] text-[var(--color-muted)]">
          {editing
            ? repeat === "once"
              ? "Updates this planned income or expense."
              : `Changes apply from ${monthLabel(editMonth)} onward. Earlier months stay as they were.`
            : "A planned income or expense. Your bank history stays as it is."}
        </p>
        <div className="mt-4 grid gap-3">
          <div>
            <p className="mb-1 text-xs font-medium text-[var(--color-muted)]">
              Type
            </p>
            <FilterBar>
              <FilterPill
                active={kind === "income"}
                onClick={() => setKind("income")}
              >
                Income
              </FilterPill>
              <FilterPill active={kind === "bill"} onClick={() => setKind("bill")}>
                Expense
              </FilterPill>
            </FilterBar>
          </div>
          <Field label="Name" required>
            <input
              className={inputClass}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={kind === "income" ? "Share sale" : "Holiday"}
              autoFocus
            />
          </Field>
          <FormGrid>
            <Field label="Amount £" required>
              <input
                {...moneyInputProps}
                min={0}
                className={inputClass}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <Field label="Date" required>
              <input
                type="date"
                className={inputClass}
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
            </Field>
          </FormGrid>
          <Field label="Repeat">
            <select
              className={selectClass}
              value={repeat}
              onChange={(e) =>
                setRepeat(e.target.value as CashflowFormState["scheduledCadence"])
              }
            >
              <option value="once">Once</option>
              <option value="monthly">Every month</option>
              <option value="annual">Every year (same month)</option>
            </select>
          </Field>
          <Field label="Note (optional)">
            <input
              className={inputClass}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short reminder"
            />
          </Field>
        </div>
        <FormActions
          sticky
          note={readOnly ? "Demo data — switch to Live to save." : undefined}
        >
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {editing && onDelete && !readOnly ? (
            <Button variant="danger" onClick={onDelete}>
              Delete event
            </Button>
          ) : null}
          <Button disabled={!canSave} onClick={submit}>
            {editing ? "Save changes" : "Add to plan"}
          </Button>
        </FormActions>
      </div>
    </div>,
    document.body,
  );
}
