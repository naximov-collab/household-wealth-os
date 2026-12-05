import type {
  PersonId,
  PrivateHolding,
  PrivatePlatform,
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
import { PERSON_OPTIONS } from "@/shared/personLabels";

export type PrivateHoldingFormValues = Omit<PrivateHolding, "id">;

export const PLATFORMS: { id: PrivatePlatform; label: string }[] = [
  { id: "crowdcube", label: "Crowdcube" },
  { id: "seedrs", label: "Seedrs" },
  { id: "other", label: "Other" },
];

export function PrivateHoldingForm({
  form,
  editingId,
  onChange,
  onSave,
  onCancel,
}: {
  form: PrivateHoldingFormValues;
  editingId: string | null;
  onChange: (next: PrivateHoldingFormValues) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title={editingId ? "Edit holding" : "New holding"}
        meta="Leave the valuation blank to use cost"
      />
      <FormGrid className="min-w-0">
        <Field label="Company" required>
          <input
            className={inputClass}
            value={form.company}
            onChange={(e) => onChange({ ...form, company: e.target.value })}
            placeholder="Northbridge Cycles"
          />
        </Field>
        <Field label="Platform">
          <select
            className={selectClass}
            value={form.platform}
            onChange={(e) =>
              onChange({ ...form, platform: e.target.value as PrivatePlatform })
            }
          >
            {PLATFORMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Person">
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
        <Field label="Quantity" hint="Number of shares">
          <input
            {...moneyInputProps}
            min="0"
            className={inputClass}
            value={form.quantity ?? ""}
            onChange={(e) =>
              onChange({
                ...form,
                quantity: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            placeholder="e.g. 250"
          />
        </Field>
        <Field label="Cost" hint="£ paid in total">
          <input
            {...moneyInputProps}
            className={inputClass}
            value={form.cost || ""}
            onChange={(e) => onChange({ ...form, cost: Number(e.target.value) })}
          />
        </Field>
        <Field
          label="Valuation"
          hint="£ in total at the latest round, or your own estimate. Optional"
        >
          <input
            {...moneyInputProps}
            className={inputClass}
            value={form.mark ?? ""}
            onChange={(e) =>
              onChange({
                ...form,
                mark: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </Field>
        <Field label="Valued on" hint="Date of that valuation">
          <input
            type="date"
            className={inputClass}
            value={form.markAsOf ?? ""}
            onChange={(e) => onChange({ ...form, markAsOf: e.target.value })}
          />
        </Field>
        <Field label="Share class">
          <input
            className={inputClass}
            value={form.shareClass ?? ""}
            onChange={(e) => onChange({ ...form, shareClass: e.target.value })}
          />
        </Field>
        <Field
          label="Haircut"
          hint="% knocked off the valuation because the shares are hard to sell, 0–100"
        >
          <input
            {...integerInputProps}
            min={0}
            max={100}
            className={inputClass}
            value={form.haircutPct != null ? form.haircutPct * 100 : ""}
            onChange={(e) =>
              onChange({
                ...form,
                haircutPct: e.target.value
                  ? Number(e.target.value) / 100
                  : undefined,
              })
            }
          />
        </Field>
        <Field
          label="Notes"
          hint="Last funding round, share price, anything worth remembering"
          className="sm:col-span-2"
        >
          <input
            className={inputClass}
            value={form.lastRoundNote ?? ""}
            onChange={(e) =>
              onChange({ ...form, lastRoundNote: e.target.value })
            }
          />
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave}>
          {editingId ? "Save changes" : "Save holding"}
        </Button>
      </FormActions>
    </Card>
  );
}
