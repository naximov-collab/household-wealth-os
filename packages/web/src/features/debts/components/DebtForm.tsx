import {
  liabilityKindLabel,
  type LiabilityKind,
  type LiabilityRecord,
  type PersonId,
  type PropertyRecord,
} from "@investment-tracker/core";
import {
  Field,
  FormActions,
  FormGrid,
  inputClass,
  integerInputProps,
  moneyInputProps,
  selectClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";
import { gbp } from "@/shared/format";
import { PERSON_OPTIONS } from "@/shared/personLabels";

export type DebtFormValues = Omit<LiabilityRecord, "id">;

export const KINDS: { id: LiabilityKind; label: string }[] = [
  { id: "mortgage", label: liabilityKindLabel("mortgage") },
  { id: "credit_card", label: liabilityKindLabel("credit_card") },
  { id: "bnpl", label: "Buy now, pay later" },
  { id: "loan", label: liabilityKindLabel("loan") },
  { id: "other", label: liabilityKindLabel("other") },
];

export function DebtForm({
  form,
  editingId,
  properties,
  bnplHint,
  onChange,
  onKindChange,
  onSave,
  onCancel,
}: {
  form: DebtFormValues;
  editingId: string | null;
  properties: PropertyRecord[];
  bnplHint: number | null;
  onChange: (next: DebtFormValues) => void;
  onKindChange: (kind: LiabilityKind) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const isBnpl = form.kind === "bnpl";
  const showUseHint =
    isBnpl &&
    bnplHint != null &&
    (form.minPayment == null || form.minPayment <= 0);

  return (
    <Card>
      <CardHeader
        title={
          editingId ? "Edit debt" : isBnpl ? "New Monzo Flex plan" : "New debt"
        }
        meta={
          isBnpl
            ? "Balance and next instalment from the Monzo app"
            : "Balances you type in yourself"
        }
      />
      {isBnpl ? (
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          Enter the total still owed on Monzo Flex or a similar plan. Most Flex
          plans are <strong>three equal monthly instalments</strong> at{" "}
          <strong>0% APR</strong> when paid on time. Copy instalments left and
          the next payment from the Monzo app.
        </p>
      ) : null}
      <FormGrid>
        <Field label="Name" required>
          <input
            className={inputClass}
            value={form.label}
            onChange={(e) => onChange({ ...form, label: e.target.value })}
            placeholder={isBnpl ? "Monzo Flex" : "Main home mortgage"}
          />
        </Field>
        <Field label="Type">
          <select
            className={selectClass}
            value={form.kind}
            onChange={(e) => onKindChange(e.target.value as LiabilityKind)}
          >
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Owner">
          <select
            className={selectClass}
            value={form.person}
            onChange={(e) =>
              onChange({ ...form, person: e.target.value as PersonId })
            }
          >
            {PERSON_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Balance" hint="£ still owed">
          <input
            {...moneyInputProps}
            className={inputClass}
            value={form.balance || ""}
            onChange={(e) =>
              onChange({ ...form, balance: Number(e.target.value) })
            }
          />
        </Field>
        <Field
          label="APR"
          hint={
            isBnpl
              ? "Yearly rate, %. Stays 0 while a Flex plan is paid on time"
              : "Yearly interest rate, %"
          }
        >
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={form.aprPct || ""}
            onChange={(e) =>
              onChange({ ...form, aprPct: Number(e.target.value) })
            }
          />
        </Field>
        <div className="min-w-0">
          <Field
            label={isBnpl ? "Next instalment" : "Minimum payment"}
            hint={
              isBnpl && bnplHint != null
                ? `£ · equal split is ${gbp(bnplHint, 2)} over ${form.termMonths} months`
                : "£ per month"
            }
          >
            <input
              {...moneyInputProps}
              className={inputClass}
              value={form.minPayment ?? ""}
              onChange={(e) =>
                onChange({
                  ...form,
                  minPayment: e.target.value ? Number(e.target.value) : undefined,
                })
              }
            />
          </Field>
          {showUseHint ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1"
              onClick={() =>
                onChange({ ...form, minPayment: bnplHint ?? undefined })
              }
            >
              Use equal split
            </Button>
          ) : null}
        </div>
        <Field
          label={isBnpl ? "Instalments left" : "Term"}
          hint={isBnpl ? undefined : "Months left to run"}
        >
          <input
            {...integerInputProps}
            className={inputClass}
            value={form.termMonths ?? ""}
            onChange={(e) =>
              onChange({
                ...form,
                termMonths: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </Field>
        {form.kind === "mortgage" ? (
          <Field label="Linked property">
            <select
              className={selectClass}
              value={form.linkedPropertyId ?? ""}
              onChange={(e) =>
                onChange({
                  ...form,
                  linkedPropertyId: e.target.value || undefined,
                })
              }
            >
              <option value="">None</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field label="Notes" className="sm:col-span-2">
          <input
            className={inputClass}
            value={form.notes ?? ""}
            onChange={(e) => onChange({ ...form, notes: e.target.value })}
            placeholder={
              isBnpl ? "e.g. Sofa · due dates in the Monzo app" : undefined
            }
          />
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave}>
          {editingId ? "Save changes" : "Save debt"}
        </Button>
      </FormActions>
    </Card>
  );
}
