import { useMemo, useState } from "react";
import {
  bnplSuggestedInstalment,
  monzoFlexDefaults,
  monthlyInterest,
  monthsToPayoff,
  newLiabilityId,
  totalDebt,
  type LiabilityKind,
  type LiabilityRecord,
  type PersonId,
} from "@investment-tracker/core";
import { Field, inputClass, moneyInputProps } from "@/shared/FormFields";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  InfoTip,
  MetricCard,
  MetricStrip,
  PageHeader,
} from "@/shared/ui";
import { SectionTabs } from "@/shell/SectionTabs";
import { IconCreditCard } from "@/shared/icons";
import { gbp } from "@/shared/format";
import {
  REVEAL_SCROLL_MARGIN,
  useRevealOnShow,
} from "@/shared/useRevealOnShow";
import { useWealth } from "@/features/wealth/WealthContext";
import { DebtCard } from "@/features/debts/components/DebtCard";
import {
  DebtForm,
  type DebtFormValues,
} from "@/features/debts/components/DebtForm";

function emptyForm(): DebtFormValues {
  return {
    label: "",
    kind: "mortgage",
    person: "joint",
    balance: 0,
    aprPct: 0,
    minPayment: undefined,
    termMonths: undefined,
    linkedPropertyId: undefined,
    notes: "",
  };
}

function formFromMonzoFlex(person: PersonId = "joint"): DebtFormValues {
  const d = monzoFlexDefaults(person);
  return {
    label: d.label,
    kind: d.kind,
    person: d.person,
    balance: d.balance,
    aprPct: d.aprPct,
    minPayment: d.minPayment,
    termMonths: d.termMonths,
    linkedPropertyId: undefined,
    notes: d.notes ?? "",
  };
}

export function DebtsPage() {
  const {
    liabilities,
    properties,
    upsertLiability,
    removeLiability,
    isReadOnly,
  } = useWealth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [showForm, setShowForm] = useState(false);
  const [formRevealNonce, setFormRevealNonce] = useState(0);
  const [extraPayment, setExtraPayment] = useState(100);
  const formRef = useRevealOnShow(showForm, formRevealNonce);

  function bumpFormReveal() {
    setFormRevealNonce((n) => n + 1);
  }

  const total = totalDebt(liabilities);
  const shortTermDebt = totalDebt(
    liabilities.filter((l) => l.kind !== "mortgage"),
  );
  const interestMo = liabilities.reduce(
    (s, l) => s + monthlyInterest(l.balance, l.aprPct),
    0,
  );
  const bnplTotal = useMemo(
    () =>
      liabilities
        .filter((l) => l.kind === "bnpl")
        .reduce((s, l) => s + Math.max(0, l.balance), 0),
    [liabilities],
  );
  const formBnplHint = useMemo(
    () => bnplSuggestedInstalment(form),
    [form],
  );

  function startAdd() {
    if (isReadOnly) {
      window.alert("Switch to Live in Settings to add your own debts.");
      return;
    }
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
    bumpFormReveal();
  }

  function startAddMonzoFlex() {
    if (isReadOnly) {
      window.alert("Switch to Live in Settings to add your own debts.");
      return;
    }
    setEditingId(null);
    setForm(formFromMonzoFlex("joint"));
    setShowForm(true);
    bumpFormReveal();
  }

  function onKindChange(kind: LiabilityKind) {
    if (kind === "bnpl") {
      // Apply Monzo Flex defaults but keep owner / any typed balance
      const flex = formFromMonzoFlex(form.person);
      setForm({
        ...flex,
        balance: form.balance > 0 ? form.balance : flex.balance,
        label:
          form.label.trim() && form.kind !== "bnpl"
            ? form.label
            : flex.label,
      });
      return;
    }
    setForm({
      ...form,
      kind,
      // Clear mortgage-only link when leaving mortgage
      linkedPropertyId: kind === "mortgage" ? form.linkedPropertyId : undefined,
    });
  }

  function startEdit(l: LiabilityRecord) {
    setEditingId(l.id);
    setForm({
      label: l.label,
      kind: l.kind,
      person: l.person,
      balance: l.balance,
      aprPct: l.aprPct,
      minPayment: l.minPayment,
      termMonths: l.termMonths,
      linkedPropertyId: l.linkedPropertyId,
      notes: l.notes ?? "",
    });
    setShowForm(true);
    bumpFormReveal();
  }

  function save() {
    if (isReadOnly) {
      window.alert("Switch to Live in Settings to save a debt.");
      return;
    }
    if (!form.label.trim()) {
      window.alert("Give the debt a name, e.g. Main home mortgage.");
      return;
    }
    if (form.balance < 0 || !Number.isFinite(form.balance)) {
      window.alert("Balance must be zero or more.");
      return;
    }
    const record: LiabilityRecord = {
      id: editingId ?? newLiabilityId(),
      label: form.label.trim(),
      kind: form.kind,
      person: form.person,
      balance: form.balance,
      aprPct: form.aprPct,
      minPayment: form.minPayment,
      termMonths: form.termMonths,
      linkedPropertyId: form.linkedPropertyId || undefined,
      notes: form.notes || undefined,
    };
    upsertLiability(record);
    setShowForm(false);
    setEditingId(null);
  }

  // Simple snowball preview: apply extra to highest APR
  const sortedByApr = [...liabilities]
    .filter((l) => l.balance > 0)
    .sort((a, b) => b.aprPct - a.aprPct);
  const focus = sortedByApr[0];
  const focusPay =
    (focus?.minPayment ?? 0) + (extraPayment > 0 ? extraPayment : 0);
  const monthsFocus =
    focus && focusPay > 0
      ? monthsToPayoff(focus.balance, focus.aprPct, focusPay)
      : null;

  return (
    <div>
      <PageHeader
        title="Debts"
        subtitle="What the household owes, the monthly cost, and how fast it could clear."
        actions={
          !isReadOnly ? (
            <>
              <Button variant="secondary" size="sm" onClick={startAddMonzoFlex}>
                Add Monzo Flex
              </Button>
              <Button size="sm" onClick={startAdd}>
                Add debt
              </Button>
            </>
          ) : undefined
        }
      />

      <SectionTabs section="money" />

      <MetricStrip className="mb-[var(--space-section)]" cols={5}>
        <MetricCard
          weight="hero"
          label="Total debt"
          value={total}
          iconTone="negative"
          icon={<IconCreditCard size={16} />}
        />
        <MetricCard
          weight="quiet"
          label="Short-term debt"
          value={shortTermDebt}
          iconTone="warn"
          footer="Everything except mortgages"
        />
        <MetricCard
          weight="quiet"
          label="Monthly interest"
          value={interestMo}
          iconTone="negative"
        />
        <MetricCard
          weight="quiet"
          label="Pay later"
          info={<InfoTip term="bnpl" />}
          value={bnplTotal}
          iconTone="warn"
          footer="Monzo Flex and similar plans"
        />
        <MetricCard
          weight="quiet"
          label="Debts listed"
          value={String(liabilities.length)}
          iconTone="neutral"
        />
      </MetricStrip>

      {liabilities.length > 0 ? (
        <Card className="mb-5">
          <CardHeader
            title="Payoff sketch"
            meta="Extra payment goes to the highest APR first"
            info={<InfoTip term="apr" />}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field
              label="Extra payment"
              hint="£ per month on top of minimums"
              className="sm:max-w-[160px]"
            >
              <input
                {...moneyInputProps}
                className={inputClass}
                value={extraPayment}
                min={0}
                onChange={(e) => setExtraPayment(Number(e.target.value))}
              />
            </Field>
            <p className="text-sm text-[var(--color-muted)]">
              {focus ? (
                <>
                  Pay <strong>{focus.label}</strong> ({focus.aprPct.toFixed(1)}%
                  APR) first. Minimum plus extra ≈ {gbp(focusPay, 0)}/mo{" "}
                  {monthsFocus != null
                    ? `clears it in about ${monthsFocus} months.`
                    : "is too low to clear it."}
                </>
              ) : (
                "No balances to pay off."
              )}
            </p>
          </div>
        </Card>
      ) : null}

      {showForm && !isReadOnly ? (
        <div ref={formRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
          <DebtForm
            form={form}
            editingId={editingId}
            properties={properties}
            bnplHint={formBnplHint}
            onChange={setForm}
            onKindChange={onKindChange}
            onSave={save}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {liabilities.length === 0 ? (
          <EmptyState
            title="No debts yet"
            description="Add a mortgage, card, or loan to see payoff and a true net worth."
            action={
              !isReadOnly ? (
                <Button onClick={startAdd}>Add debt</Button>
              ) : undefined
            }
          />
        ) : (
          liabilities.map((l) => (
            <DebtCard
              key={l.id}
              liability={l}
              linkedProperty={properties.find(
                (p) => p.id === l.linkedPropertyId,
              )}
              readOnly={isReadOnly}
              onEdit={() => startEdit(l)}
              onRemove={() => {
                if (
                  confirm(
                    `Delete ${l.label}? It will no longer count against net worth.`,
                  )
                )
                  removeLiability(l.id);
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}
