import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  cashRunwayMonths,
  emergencyFundTarget,
  isActivePlannedItem,
  isRegularItem,
  isScheduledItem,
  monthlyDiscretionary,
  monthlyEssentials,
  monthlyIncome,
  monthlyNet,
  newCashflowItemId,
  plannedStartMonth,
  projectCashPath,
  cashBufferAsOf,
  currentDate,
  totalCashBuffer,
  type CashflowItem,
  type CashflowKind,
  withLiquidCash,
} from "@investment-tracker/core";
import { SectionTabs } from "@/shell/SectionTabs";
import { ForecastItemForm } from "@/features/cashflow/components/ForecastItemForm";
import { ForecastItemList } from "@/features/cashflow/components/ForecastItemList";
import { ForecastPurchaseSection } from "@/features/cashflow/components/ForecastPurchaseSection";
import { ForecastWhatIf } from "@/features/cashflow/components/ForecastWhatIf";
import {
  emptyCashflowForm,
  formToItem,
  itemToForm,
  type CashflowFormState,
} from "@/features/cashflow/lib/cashflowForm";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import {
  Field,
  inputClass,
  integerInputProps,
  moneyInputProps,
} from "@/shared/FormFields";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  InfoTip,
  Money,
  PageHeader,
} from "@/shared/ui";
import { gbp } from "@/shared/format";
import { useAppMode } from "@/features/settings/state/AppModeContext";

export function CashflowForecastPage() {
  const { isDemo } = useAppMode();
  const {
    book,
    isReadOnly,
    setCashBalance,
    setEmergencyMonths,
    upsertItem,
    removeItem,
    editPlannedFromMonth,
    deletePlannedFromMonth,
    retireCoveredPlans,
    syncRecurringFromBank,
  } = useCashflow();
  const { book: bankBook } = useBanking();
  const bankCash = totalCashBuffer(bankBook.accounts);

  useEffect(() => {
    if (isDemo) return;
    retireCoveredPlans(bankBook.transactions);
    syncRecurringFromBank(bankBook.transactions);
  }, [isDemo, bankBook.transactions, retireCoveredPlans, syncRecurringFromBank]);

  // Two years is what the calendar walks; the purchase check uses the same span.
  const horizon = 24;
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CashflowFormState>(emptyCashflowForm());

  const regularIncome = book.items.filter(
    (i) => i.kind === "income" && isRegularItem(i),
  );
  const regularSpend = book.items.filter(
    (i) => i.kind !== "income" && isRegularItem(i),
  );
  const scheduled = book.items
    .filter(isActivePlannedItem)
    .slice()
    .sort((a, b) => {
      const ka = a.whenMonth ?? `0000-${String(a.annualMonth ?? 0).padStart(2, "0")}`;
      const kb = b.whenMonth ?? `0000-${String(b.annualMonth ?? 0).padStart(2, "0")}`;
      return ka.localeCompare(kb);
    });

  const income = monthlyIncome(book.items);
  const essentials = monthlyEssentials(book.items);
  const discretionary = monthlyDiscretionary(book.items);
  const net = monthlyNet(book.items);
  // Typed cash, or the bank cash buffer when none is typed — as on Today.
  const liquidCash = withLiquidCash(book, bankBook.accounts).cashBalance;
  const runway = cashRunwayMonths(liquidCash, essentials);
  const emergencyTarget = emergencyFundTarget(
    essentials,
    book.emergencyMonthsTarget,
  );
  const emergencyOk = liquidCash >= emergencyTarget;

  const forecast = useMemo(
    () => projectCashPath({ book, months: horizon }),
    [book, horizon],
  );

  function startAdd(
    kind: CashflowKind = "income",
    timing: CashflowFormState["timing"] = "regular",
  ) {
    setEditingId(null);
    setForm(emptyCashflowForm(kind, timing));
    setShowForm(true);
  }

  function startEdit(item: CashflowItem) {
    setEditingId(item.id);
    setForm(itemToForm(item));
    setShowForm(true);
  }

  function saveItem() {
    if (isReadOnly || !form.label.trim() || form.amount <= 0) return;
    if (
      form.timing === "scheduled" &&
      (form.scheduledCadence === "once" || form.scheduledCadence === "monthly") &&
      !form.whenMonth
    ) {
      return;
    }
    const next = formToItem(form, editingId ?? newCashflowItemId());
    if (editingId) {
      const prev = book.items.find((x) => x.id === editingId);
      if (prev && isScheduledItem(prev)) {
        editPlannedFromMonth(editingId, plannedStartMonth(prev), next);
      } else {
        upsertItem(next);
      }
    } else {
      upsertItem(next);
    }
    setShowForm(false);
  }

  function deleteItem(item: CashflowItem) {
    if (isReadOnly) return;
    if (isScheduledItem(item)) {
      deletePlannedFromMonth(item.id, plannedStartMonth(item));
    } else {
      removeItem(item.id);
    }
  }

  const addAction = (
    kind: CashflowKind,
    timing: CashflowFormState["timing"],
    label: string,
  ) =>
    !isReadOnly ? (
      <Button variant="ghost" size="sm" onClick={() => startAdd(kind, timing)}>
        {label}
      </Button>
    ) : null;

  return (
    <div>
      <PageHeader
        title="Plan"
        subtitle="Regular income, bills, and one-off events the calendar projects from."
        meta={<Disclaimer variant="chip" />}
        actions={
          <Link to="/accounts">
            <Button variant="secondary" size="sm">
              Open accounts
            </Button>
          </Link>
        }
      />

      <SectionTabs section="money" />

      {/* Summary KPIs */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          {!isReadOnly ? (
            <>
              <Field label="Cash balance">
                <input
                  {...moneyInputProps}
                  className={`${inputClass} font-semibold tabular`}
                  value={book.cashBalance || ""}
                  onChange={(e) => setCashBalance(Number(e.target.value))}
                  placeholder={
                    bankCash > 0 ? String(Math.round(bankCash)) : undefined
                  }
                />
              </Field>
              {book.cashBalance <= 0 && bankCash > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 -ml-3"
                  onClick={() =>
                    setCashBalance(
                      bankCash,
                      cashBufferAsOf(bankBook.accounts) ?? currentDate(),
                    )
                  }
                >
                  Use cash buffer ({gbp(bankCash, 0)})
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-xs text-[var(--color-muted)]">Cash balance</p>
              <div className="mt-1">
                <Money value={book.cashBalance} size="lg" />
              </div>
            </>
          )}
        </Card>
        <Card>
          <p className="text-xs text-[var(--color-muted)]">Regular income /mo</p>
          <div className="mt-1">
            <Money value={income} size="lg" />
          </div>
        </Card>
        <Card>
          <p className="text-xs text-[var(--color-muted)]">Regular spending /mo</p>
          <div className="mt-1">
            <Money value={essentials + discretionary} size="lg" />
          </div>
          <p className="mt-1 text-[11px] text-[var(--color-muted)]">
            Essentials {gbp(essentials, 0)} <InfoTip term="essentials" /> ·
            discretionary {gbp(discretionary, 0)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-[var(--color-muted)]">
            Cash runway <InfoTip term="runway" />
          </p>
          <p className="mt-1 text-2xl font-semibold tabular">
            {runway >= 99 ? "∞" : runway.toFixed(1)}
            <span className="ml-1 text-sm font-medium text-[var(--color-muted)]">
              months
            </span>
          </p>
          <p className="mt-1 text-[11px] text-[var(--color-muted)]">
            Left over {gbp(net, 0)}/mo · emergency fund{" "}
            {emergencyOk ? "on target" : `${gbp(emergencyTarget, 0)} needed`}
          </p>
        </Card>
      </div>

      {/* Three capture sections */}
      <div className="mb-5 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Regular income"
            meta="Salary · rent received · benefits"
            action={addAction("income", "regular", "Add income")}
          />
          <ForecastItemList
            items={regularIncome}
            empty="No regular income yet. Add a salary or other monthly income."
            readOnly={isReadOnly}
            onEdit={startEdit}
            onDelete={deleteItem}
          />
        </Card>
        <Card>
          <CardHeader
            title="Regular spending"
            meta="Bills · everyday outgoings"
            action={addAction("bill", "regular", "Add bill")}
          />
          <ForecastItemList
            items={regularSpend}
            empty="No regular spending yet. Add the mortgage, utilities, or food shop."
            readOnly={isReadOnly}
            onEdit={startEdit}
            onDelete={deleteItem}
          />
        </Card>
        <Card>
          <CardHeader
            title="Planned events"
            meta="Tax bills · share sales · holidays"
            action={addAction("bill", "scheduled", "Add event")}
          />
          <ForecastItemList
            items={scheduled}
            empty="No planned events yet. Add a bill, income, or one-off to shape the forecast."
            readOnly={isReadOnly}
            onEdit={startEdit}
            onDelete={deleteItem}
          />
          {!isReadOnly ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => startAdd("income", "scheduled")}
              >
                <span className="text-[var(--color-positive)]">Add future income</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => startAdd("bill", "scheduled")}
              >
                <span className="text-[var(--color-negative)]">Add future expense</span>
              </Button>
            </div>
          ) : null}
        </Card>
      </div>

      {/* Emergency + quick scenario */}
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Emergency fund"
            meta="Months of essential spending to keep in cash"
          />
          <div className="flex flex-wrap items-end gap-3">
            {!isReadOnly ? (
              <Field label="Months to keep" className="w-36">
                <input
                  {...integerInputProps}
                  min={0}
                  max={24}
                  className={inputClass}
                  value={book.emergencyMonthsTarget}
                  onChange={(e) => setEmergencyMonths(Number(e.target.value))}
                />
              </Field>
            ) : (
              <p className="text-sm">
                Target {book.emergencyMonthsTarget} months ·{" "}
                {gbp(emergencyTarget, 0)}
              </p>
            )}
            <Chip tone={emergencyOk ? "positive" : "warn"}>
              {emergencyOk ? "On target" : "Below target"}
            </Chip>
          </div>
        </Card>
        <ForecastWhatIf book={book} horizon={horizon} />
      </div>

      <ForecastPurchaseSection book={book} forecast={forecast} />

      {showForm && !isReadOnly ? (
        <ForecastItemForm
          form={form}
          onChange={setForm}
          editing={editingId != null}
          onSave={saveItem}
          onCancel={() => setShowForm(false)}
        />
      ) : null}
    </div>
  );
}
