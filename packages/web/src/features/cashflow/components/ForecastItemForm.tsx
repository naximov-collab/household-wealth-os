import type { CashflowKind, PersonId } from "@investment-tracker/core";
import {
  MONTH_NAMES,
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
import { PERSON_OPTIONS } from "@/shared/personLabels";
import { Button, Card, CardHeader, FilterBar, FilterPill } from "@/shared/ui";

export function ForecastItemForm({
  form,
  onChange,
  editing,
  onSave,
  onCancel,
}: {
  form: CashflowFormState;
  onChange: (next: CashflowFormState) => void;
  editing: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const scheduled = form.timing === "scheduled";
  const needsMonth =
    scheduled &&
    (form.scheduledCadence === "once" || form.scheduledCadence === "monthly");
  const canSave =
    form.label.trim().length > 0 &&
    form.amount > 0 &&
    (!needsMonth || !!form.whenMonth);

  return (
    <Card className="mb-5">
      <CardHeader
        title={editing ? "Edit plan item" : "Add to plan"}
        meta={
          form.timing === "regular"
            ? "Repeats every week, month, or year"
            : "Once · every month from a start month · every year"
        }
      />
      <FilterBar className="mb-3">
        <FilterPill
          active={form.timing === "regular"}
          onClick={() => onChange({ ...form, timing: "regular" })}
        >
          Regular
        </FilterPill>
        <FilterPill
          active={scheduled}
          onClick={() => onChange({ ...form, timing: "scheduled" })}
        >
          Planned
        </FilterPill>
      </FilterBar>
      <FormGrid>
        <Field label="Name" required>
          <input
            className={inputClass}
            value={form.label}
            onChange={(e) => onChange({ ...form, label: e.target.value })}
            placeholder={
              scheduled
                ? form.kind === "income"
                  ? "Share sale proceeds"
                  : "HMRC self-assessment"
                : "Salary or mortgage"
            }
          />
        </Field>
        <Field label="Type">
          <select
            className={selectClass}
            value={form.kind}
            onChange={(e) =>
              onChange({ ...form, kind: e.target.value as CashflowKind })
            }
          >
            <option value="income">Income</option>
            <option value="bill">Essential bill or tax</option>
            <option value="discretionary">Discretionary spending</option>
          </select>
        </Field>
        <Field label="Amount £" required>
          <input
            {...moneyInputProps}
            className={inputClass}
            value={form.amount || ""}
            onChange={(e) =>
              onChange({ ...form, amount: Number(e.target.value) })
            }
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

        {!scheduled ? (
          <Field label="How often">
            <select
              className={selectClass}
              value={form.regularCadence}
              onChange={(e) =>
                onChange({
                  ...form,
                  regularCadence: e.target
                    .value as CashflowFormState["regularCadence"],
                })
              }
            >
              <option value="monthly">Every month</option>
              <option value="weekly">Every week</option>
              <option value="annual">Every year (spread across the months)</option>
            </select>
          </Field>
        ) : (
          <>
            <Field label="Schedule">
              <select
                className={selectClass}
                value={form.scheduledCadence}
                onChange={(e) =>
                  onChange({
                    ...form,
                    scheduledCadence: e.target
                      .value as CashflowFormState["scheduledCadence"],
                  })
                }
              >
                <option value="once">Once</option>
                <option value="monthly">Every month</option>
                <option value="annual">Every year (same month)</option>
              </select>
            </Field>
            {form.scheduledCadence === "annual" ? (
              <Field label="Month of year">
                <select
                  className={selectClass}
                  value={form.annualMonth}
                  onChange={(e) =>
                    onChange({ ...form, annualMonth: Number(e.target.value) })
                  }
                >
                  {MONTH_NAMES.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field
                label={
                  form.scheduledCadence === "monthly"
                    ? "Starting month"
                    : "Which month"
                }
                required
              >
                <input
                  type="month"
                  className={inputClass}
                  value={form.whenMonth}
                  onChange={(e) =>
                    onChange({ ...form, whenMonth: e.target.value })
                  }
                />
              </Field>
            )}
          </>
        )}

        <Field label="Category">
          <input
            className={inputClass}
            value={form.category}
            onChange={(e) => onChange({ ...form, category: e.target.value })}
            placeholder="Salary · Tax · Travel"
          />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <input
            className={inputClass}
            value={form.notes}
            onChange={(e) => onChange({ ...form, notes: e.target.value })}
          />
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave} disabled={!canSave}>
          {editing ? "Save changes" : "Add to plan"}
        </Button>
      </FormActions>
    </Card>
  );
}
