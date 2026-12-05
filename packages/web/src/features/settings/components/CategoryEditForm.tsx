import type { CashflowKind } from "@investment-tracker/core";
import {
  Field,
  FormActions,
  FormGrid,
  inputClass,
  selectClass,
  textareaClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";

const KIND_OPTIONS: { id: CashflowKind; label: string }[] = [
  { id: "income", label: "Income" },
  { id: "bill", label: "Essential / bill" },
  { id: "discretionary", label: "Discretionary" },
];

type Props = {
  editId: string;
  name: string;
  kindOut: CashflowKind;
  kindIn: CashflowKind;
  keywordsText: string;
  onName: (v: string) => void;
  onKindOut: (v: CashflowKind) => void;
  onKindIn: (v: CashflowKind) => void;
  onKeywords: (v: string) => void;
  onCancel: () => void;
  onSave: () => void;
};

export function CategoryEditForm({
  editId,
  name,
  kindOut,
  kindIn,
  keywordsText,
  onName,
  onKindOut,
  onKindIn,
  onKeywords,
  onCancel,
  onSave,
}: Props) {
  const isBuiltin = editId.startsWith("builtin-");
  return (
    <Card className="mb-5">
      <CardHeader
        title={
          editId === "new"
            ? "New category"
            : isBuiltin
              ? `Edit keywords · ${name}`
              : "Edit category"
        }
        meta={
          isBuiltin
            ? "Name stays fixed · keywords only"
            : "Rename merges if the name already exists · kinds · keywords"
        }
      />
      <FormGrid>
        <Field
          label="Name"
          required={!isBuiltin}
          hint={
            isBuiltin
              ? "Built-in names cannot be renamed"
              : editId !== "new"
                ? "Changing the name retags matching transactions"
                : undefined
          }
        >
          <input
            className={inputClass}
            value={name}
            disabled={isBuiltin}
            onChange={(e) => onName(e.target.value)}
            placeholder="e.g. Kids activities"
          />
        </Field>
        {!isBuiltin ? (
          <>
            <Field label="Money out counts as">
              <select
                className={selectClass}
                value={kindOut}
                onChange={(e) => onKindOut(e.target.value as CashflowKind)}
              >
                {KIND_OPTIONS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Money in counts as">
              <select
                className={selectClass}
                value={kindIn}
                onChange={(e) => onKindIn(e.target.value as CashflowKind)}
              >
                {KIND_OPTIONS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : null}
        <Field
          label="Keywords (comma-separated)"
          className="sm:col-span-2"
          hint="Merchant text containing any keyword is tagged with this category"
        >
          <textarea
            className={textareaClass}
            value={keywordsText}
            onChange={(e) => onKeywords(e.target.value)}
            placeholder="waitrose, tesco, sainsbury"
          />
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave} disabled={!name.trim()}>
          {isBuiltin ? "Save keywords" : "Save category"}
        </Button>
      </FormActions>
    </Card>
  );
}

export { KIND_OPTIONS };

export function kindLabel(kind: CashflowKind): string {
  return KIND_OPTIONS.find((k) => k.id === kind)?.label ?? kind;
}
