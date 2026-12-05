/** Add / edit form for a bank account (current, savings, card, BNPL). */

import type { BankAccount, BankAccountType, PersonId } from "@investment-tracker/core";
import {
  Field,
  FormActions,
  FormGrid,
  checkboxClass,
  inputClass,
  moneyInputProps,
  selectClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";
import { PERSON_OPTIONS } from "@/shared/personLabels";
import { currentDate } from "@investment-tracker/core";

type AccountFormValue = Omit<BankAccount, "id">;

export const ACCOUNT_TYPES: { id: BankAccountType; label: string }[] = [
  { id: "current", label: "Current account" },
  { id: "savings", label: "Savings account" },
  { id: "credit_card", label: "Credit card" },
  { id: "bnpl", label: "BNPL (Monzo Flex)" },
  { id: "other", label: "Other" },
];

export function emptyAccount(): AccountFormValue {
  return {
    label: "",
    institution: "",
    type: "current",
    person: "joint",
    balance: 0,
    includeInCashBuffer: true,
    asOf: currentDate(),
    notes: "",
    source: "manual",
  };
}

/** Manual savings pot — balance only, no statements required. */
export function emptySavingsAccount(): AccountFormValue {
  return {
    label: "",
    institution: "",
    type: "savings",
    person: "joint",
    balance: 0,
    includeInCashBuffer: true,
    asOf: currentDate(),
    notes: "",
    source: "manual",
  };
}

export function AccountForm({
  form,
  setForm,
  editing,
  onSave,
  onCancel,
}: {
  form: AccountFormValue;
  setForm: (next: AccountFormValue) => void;
  editing: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const isSavings = form.type === "savings";
  const isDebt = form.type === "credit_card" || form.type === "bnpl";
  return (
    <Card>
      <CardHeader
        title={
          editing
            ? "Edit account"
            : isSavings
              ? "New savings account"
              : "New account"
        }
        meta={
          isSavings
            ? "Balance only · no statement needed"
            : "Balance now · import statements later"
        }
      />
      {isSavings ? (
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          For NS&amp;I, Bondsmith, Monzo pots, Premium Bonds and the like. Type
          the latest balance whenever it changes; no statement needed.
        </p>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <FormGrid>
          <Field label="Account name" required>
            <input
              className={inputClass}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              placeholder={
                isSavings
                  ? "e.g. NS&I · Bondsmith · Rainy day pot"
                  : "e.g. Joint current"
              }
            />
          </Field>
          <Field label="Bank or provider">
            <input
              className={inputClass}
              value={form.institution ?? ""}
              onChange={(e) =>
                setForm({ ...form, institution: e.target.value })
              }
              placeholder={
                isSavings ? "NS&I / Bondsmith / Monzo / …" : "NatWest / Monzo / …"
              }
            />
          </Field>
          <Field label="Type">
            <select
              className={selectClass}
              value={form.type}
              onChange={(e) => {
                const type = e.target.value as BankAccountType;
                setForm({
                  ...form,
                  type,
                  includeInCashBuffer:
                    type !== "credit_card" && type !== "bnpl",
                });
              }}
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Owner">
            <select
              className={selectClass}
              value={form.person}
              onChange={(e) =>
                setForm({ ...form, person: e.target.value as PersonId })
              }
            >
              {PERSON_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Balance (£)">
            <input
              {...moneyInputProps}
              step="0.01"
              className={inputClass}
              value={form.balance || ""}
              onChange={(e) =>
                setForm({ ...form, balance: Number(e.target.value) })
              }
            />
          </Field>
          <Field label="Balance as of">
            <input
              type="date"
              className={inputClass}
              value={form.asOf}
              onChange={(e) => setForm({ ...form, asOf: e.target.value })}
            />
          </Field>
          {!isDebt ? (
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                className={`mt-0.5 ${checkboxClass}`}
                checked={form.includeInCashBuffer}
                onChange={(e) =>
                  setForm({ ...form, includeInCashBuffer: e.target.checked })
                }
              />
              <span>
                Count in cash buffer
                <span className="text-[var(--color-muted)]">
                  {" "}
                  — feeds Cashflow and Home net worth
                  {isSavings ? "; usually yes for easy-access savings" : ""}
                </span>
              </span>
            </label>
          ) : (
            <Field
              label="APR (%)"
              hint="Yearly cost of the borrowing, including standard fees"
            >
              <input
                {...moneyInputProps}
                step="0.1"
                className={inputClass}
                value={form.aprPct ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    aprPct: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
              />
            </Field>
          )}
          {isSavings ? (
            <Field label="Notes" className="sm:col-span-2">
              <input
                className={inputClass}
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Optional · e.g. 4.5% AER, notice period"
              />
            </Field>
          ) : null}
        </FormGrid>
        <FormActions>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!form.label.trim()}>
            Save account
          </Button>
        </FormActions>
      </form>
    </Card>
  );
}
