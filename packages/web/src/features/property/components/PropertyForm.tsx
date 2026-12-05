import type {
  LiabilityRecord,
  PersonId,
  PropertyKind,
  PropertyRecord,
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

export type PropertyFormValues = Omit<PropertyRecord, "id">;

export const KINDS: { id: PropertyKind; label: string }[] = [
  { id: "main_home", label: "Main home" },
  { id: "btl", label: "Buy to let" },
  { id: "other", label: "Other" },
];

export function PropertyForm({
  form,
  editingId,
  mortgages,
  onChange,
  onSave,
  onCancel,
}: {
  form: PropertyFormValues;
  editingId: string | null;
  mortgages: LiabilityRecord[];
  onChange: (next: PropertyFormValues) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const rental = form.kind === "btl" || form.kind === "other";

  return (
    <Card>
      <CardHeader
        title={editingId ? "Edit property" : "New property"}
        meta="Your own estimate of what it is worth"
      />
      <FormGrid className="min-w-0">
        <Field label="Name" required>
          <input
            className={inputClass}
            value={form.label}
            onChange={(e) => onChange({ ...form, label: e.target.value })}
            placeholder="Main home"
          />
        </Field>
        <Field label="Type">
          <select
            className={selectClass}
            value={form.kind}
            onChange={(e) =>
              onChange({ ...form, kind: e.target.value as PropertyKind })
            }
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
        <Field label="Ownership share" hint="% of this property you own">
          <input
            {...integerInputProps}
            className={inputClass}
            value={form.ownershipPct}
            min={0}
            max={100}
            onChange={(e) =>
              onChange({ ...form, ownershipPct: Number(e.target.value) })
            }
          />
        </Field>
        <Field label="Purchase price" hint="£ paid when you bought it">
          <input
            {...moneyInputProps}
            className={inputClass}
            value={form.purchasePrice || ""}
            onChange={(e) =>
              onChange({ ...form, purchasePrice: Number(e.target.value) })
            }
          />
        </Field>
        <Field label="Purchase date">
          <input
            type="date"
            className={inputClass}
            value={form.purchaseDate}
            onChange={(e) =>
              onChange({ ...form, purchaseDate: e.target.value })
            }
          />
        </Field>
        <Field
          label="Estimated value"
          hint="£ today, your best estimate"
          required
        >
          <input
            {...moneyInputProps}
            className={inputClass}
            value={form.estimatedValue || ""}
            onChange={(e) =>
              onChange({ ...form, estimatedValue: Number(e.target.value) })
            }
          />
        </Field>
        <Field label="Valued on" hint="Date of that estimate">
          <input
            type="date"
            className={inputClass}
            value={form.valueAsOf}
            onChange={(e) => onChange({ ...form, valueAsOf: e.target.value })}
          />
        </Field>
        {rental ? (
          <>
            <Field label="Rent" hint="£ received per month">
              <input
                {...moneyInputProps}
                className={inputClass}
                value={form.monthlyRent ?? ""}
                onChange={(e) =>
                  onChange({
                    ...form,
                    monthlyRent: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
              />
            </Field>
            <Field
              label="Running costs"
              hint="£ per month: agent, insurance, repairs, service charge"
            >
              <input
                {...moneyInputProps}
                className={inputClass}
                value={form.monthlyCosts ?? ""}
                onChange={(e) =>
                  onChange({
                    ...form,
                    monthlyCosts: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
              />
            </Field>
          </>
        ) : null}
        <Field label="Linked mortgage">
          <select
            className={selectClass}
            value={form.linkedLiabilityId ?? ""}
            onChange={(e) =>
              onChange({
                ...form,
                linkedLiabilityId: e.target.value || undefined,
              })
            }
          >
            <option value="">None</option>
            {mortgages.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({gbp(m.balance, 0)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <input
            className={inputClass}
            value={form.notes ?? ""}
            onChange={(e) => onChange({ ...form, notes: e.target.value })}
          />
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave}>
          {editingId ? "Save changes" : "Save property"}
        </Button>
      </FormActions>
    </Card>
  );
}
