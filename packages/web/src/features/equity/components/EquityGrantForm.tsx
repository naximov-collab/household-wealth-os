import {
  defaultMaturityFromStart,
  type EquityGrant,
  type EquityGrantStatus,
  type EquitySchemeType,
  type PersonId,
  currentDate,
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

export type EquityGrantFormValues = Omit<EquityGrant, "id">;

export const SCHEMES: { id: EquitySchemeType; label: string }[] = [
  { id: "sharesave", label: "Sharesave" },
  { id: "sip", label: "Share Incentive Plan" },
  { id: "other", label: "Other" },
];

export const STATUSES: { id: EquityGrantStatus; label: string }[] = [
  { id: "saving", label: "Saving" },
  { id: "matured", label: "Matured" },
  { id: "exercised", label: "Exercised" },
  { id: "lapsed", label: "Lapsed" },
  { id: "cancelled", label: "Cancelled" },
];

export function EquityGrantForm({
  form,
  editingId,
  onChange,
  onSave,
  onCancel,
}: {
  form: EquityGrantFormValues;
  editingId: string | null;
  onChange: (next: EquityGrantFormValues) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title={editingId ? "Edit grant" : "New grant"}
        meta="Add a ticker to pull the live share price"
      />
      <FormGrid className="min-w-0">
        <Field label="Name" required>
          <input
            className={inputClass}
            value={form.label}
            onChange={(e) => onChange({ ...form, label: e.target.value })}
            placeholder="Employer Sharesave 2025"
          />
        </Field>
        <Field
          label="Ticker"
          hint="Stock symbol for the live share price, e.g. AAPL. Leave blank to type prices in yourself."
        >
          <input
            className={inputClass}
            value={form.ticker ?? ""}
            onChange={(e) =>
              onChange({ ...form, ticker: e.target.value.toUpperCase() })
            }
            placeholder="AAPL"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </Field>
        <Field label="Scheme">
          <select
            className={selectClass}
            value={form.scheme}
            onChange={(e) =>
              onChange({ ...form, scheme: e.target.value as EquitySchemeType })
            }
          >
            {SCHEMES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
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
        <Field label="Status">
          <select
            className={selectClass}
            value={form.status}
            onChange={(e) =>
              onChange({ ...form, status: e.target.value as EquityGrantStatus })
            }
          >
            {STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start date">
          <input
            type="date"
            className={inputClass}
            value={form.startDate}
            onChange={(e) => {
              const startDate = e.target.value;
              onChange({
                ...form,
                startDate,
                maturityDate:
                  form.scheme === "sharesave"
                    ? defaultMaturityFromStart(startDate)
                    : form.maturityDate,
              });
            }}
          />
        </Field>
        <Field label="Maturity date">
          <input
            type="date"
            className={inputClass}
            value={form.maturityDate}
            onChange={(e) => onChange({ ...form, maturityDate: e.target.value })}
          />
        </Field>
        <Field
          label="Option price"
          hint="£ per share, fixed at the start of the plan"
        >
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={form.optionPrice || ""}
            onChange={(e) =>
              onChange({ ...form, optionPrice: Number(e.target.value) })
            }
          />
        </Field>
        <Field
          label="Share price"
          hint="£ per share. Filled in from the ticker when you refresh prices; you can override it."
        >
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={form.shareMark || ""}
            onChange={(e) =>
              onChange({
                ...form,
                shareMark: Number(e.target.value),
                markAsOf: currentDate(),
              })
            }
          />
        </Field>
        <Field label="Options" hint="Number of options or shares in the grant">
          <input
            {...integerInputProps}
            className={inputClass}
            value={form.quantity || ""}
            onChange={(e) =>
              onChange({ ...form, quantity: Number(e.target.value) })
            }
          />
        </Field>
        <Field
          label="Monthly saving"
          hint="£ saved each month — the EquatePlus “Monthly Contribution”, not the bonus"
        >
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={form.monthlyContribution ?? ""}
            onChange={(e) =>
              onChange({
                ...form,
                monthlyContribution: e.target.value
                  ? Number(e.target.value)
                  : undefined,
              })
            }
          />
        </Field>
        <Field
          label="Bonus at maturity"
          hint="£ tax-free bonus paid at the end, separate from the value of the options"
        >
          <input
            {...moneyInputProps}
            step="0.01"
            className={inputClass}
            value={form.bonusAtMaturity ?? ""}
            onChange={(e) =>
              onChange({
                ...form,
                bonusAtMaturity: e.target.value
                  ? Number(e.target.value)
                  : undefined,
              })
            }
          />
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
          {editingId ? "Save changes" : "Save grant"}
        </Button>
      </FormActions>
    </Card>
  );
}
