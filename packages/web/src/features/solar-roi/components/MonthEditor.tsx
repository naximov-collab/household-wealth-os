import type { Ref } from "react";
import {
  Field,
  FormActions,
  FormGrid,
  inputClass,
  moneyInputProps,
} from "@/shared/FormFields";
import { Button } from "@/shared/ui";
import { REVEAL_SCROLL_MARGIN } from "@/shared/useRevealOnShow";
import type { MonthDraft } from "@/features/solar-roi/lib/energyMonthDraft";

export function MonthEditor({
  draft,
  editingMonth,
  isReadOnly,
  canSave,
  previewNote,
  containerRef,
  onChange,
  onSave,
  onCancel,
}: {
  draft: MonthDraft;
  editingMonth: string | null;
  isReadOnly: boolean;
  canSave: boolean;
  previewNote: string;
  containerRef: Ref<HTMLDivElement>;
  onChange: (next: MonthDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      ref={containerRef}
      className={`mb-4 rounded-[var(--radius-md)] border border-[var(--color-accent)]/20 bg-[var(--color-wash-accent)] p-3 ${REVEAL_SCROLL_MARGIN}`}
    >
      <FormGrid cols={3} className="min-w-0">
        <Field label="Month">
          <input
            type="month"
            className={inputClass}
            value={draft.month}
            disabled={isReadOnly || editingMonth != null}
            onChange={(e) => onChange({ ...draft, month: e.target.value })}
          />
        </Field>
        <Field label="Net bill" hint="£ for the month after any export credit" required>
          <input
            {...moneyInputProps}
            step="0.01"
            required
            className={inputClass}
            value={draft.actualNetGbp}
            onChange={(e) =>
              onChange({ ...draft, actualNetGbp: e.target.value })
            }
          />
        </Field>
        <Field label="Electricity import" hint="£ · optional">
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={draft.importGbp}
            onChange={(e) => onChange({ ...draft, importGbp: e.target.value })}
          />
        </Field>
        <Field label="Gas" hint="£ · optional">
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={draft.gasGbp}
            onChange={(e) => onChange({ ...draft, gasGbp: e.target.value })}
          />
        </Field>
        <Field label="Export credit" hint="£ · optional">
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={draft.exportGbp}
            onChange={(e) => onChange({ ...draft, exportGbp: e.target.value })}
          />
        </Field>
      </FormGrid>
      <FormActions
        note={`Net bill is required; import, gas, and export can stay empty.${previewNote} Save writes this month straight away.`}
      >
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!canSave} onClick={onSave}>
          {editingMonth ? "Save changes" : "Add month"}
        </Button>
      </FormActions>
    </div>
  );
}
