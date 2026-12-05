import type { PersonId } from "@investment-tracker/core";
import {
  Field,
  FormActions,
  FormGrid,
  inputClass,
  selectClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";
import { PERSON_OPTIONS } from "@/shared/personLabels";

/** Draft form keeps numeric fields as strings so values like 0.078 can be typed. */
export type CryptoFormValues = {
  asset: string;
  label: string;
  quantity: string;
  costGbp: string;
  priceGbp: string;
  marketValueGbp: string;
  venue: string;
  person: PersonId;
  markAsOf: string;
  notes: string;
};

/**
 * Free-text decimal entry (not type="number") so commas and tiny fractions
 * paste cleanly; the page parses on save.
 */
const decimalProps = {
  type: "text",
  inputMode: "decimal",
  autoComplete: "off",
} as const;

export function CryptoPositionForm({
  form,
  editingId,
  error,
  onChange,
  onSave,
  onCancel,
}: {
  form: CryptoFormValues;
  editingId: string | null;
  error: string | null;
  onChange: (next: CryptoFormValues) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title={editingId ? "Edit position" : "New position"}
        meta="Fractional quantities are fine · enter a price per coin or a total value"
      />
      <FormGrid>
        <Field label="Coin" hint="Ticker symbol, e.g. BTC or ETH" required>
          <input
            className={inputClass}
            value={form.asset}
            onChange={(e) => onChange({ ...form, asset: e.target.value })}
            placeholder="BTC"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </Field>
        <Field label="Name">
          <input
            className={inputClass}
            value={form.label}
            onChange={(e) => onChange({ ...form, label: e.target.value })}
            placeholder="Bitcoin"
          />
        </Field>
        <Field label="Quantity" required error={error}>
          <input
            {...decimalProps}
            className={inputClass}
            aria-invalid={error ? true : undefined}
            value={form.quantity}
            onChange={(e) => onChange({ ...form, quantity: e.target.value })}
            placeholder="e.g. 0.078"
          />
        </Field>
        <Field label="Cost" hint="£ paid in total, across every buy">
          <input
            {...decimalProps}
            className={inputClass}
            value={form.costGbp}
            onChange={(e) => onChange({ ...form, costGbp: e.target.value })}
            placeholder="0"
          />
        </Field>
        <Field
          label="Price per coin"
          hint="£ · Refresh prices fills this in for you"
        >
          <input
            {...decimalProps}
            className={inputClass}
            value={form.priceGbp}
            onChange={(e) => onChange({ ...form, priceGbp: e.target.value })}
            placeholder="Filled by Refresh prices"
          />
        </Field>
        <Field
          label="Total value"
          hint="£ · use instead of price × quantity if you know the total"
        >
          <input
            {...decimalProps}
            className={inputClass}
            value={form.marketValueGbp}
            onChange={(e) =>
              onChange({ ...form, marketValueGbp: e.target.value })
            }
            placeholder="Optional"
          />
        </Field>
        <Field label="Exchange or wallet">
          <input
            className={inputClass}
            value={form.venue}
            onChange={(e) => onChange({ ...form, venue: e.target.value })}
          />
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
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave}>
          {editingId ? "Save changes" : "Save position"}
        </Button>
      </FormActions>
    </Card>
  );
}
