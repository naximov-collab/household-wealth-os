import { useMemo, useRef, useState } from "react";
import {
  averageMonthlyByCategory,
  categoriseAll,
  monthlyOutflows,
  newBankAccountId,
  spendCategoryOptions,
  suggestCashflowFromBank,
  withoutRecurringTransactions,
  cashBufferAsOf,
  currentDate,
  totalCardDebt,
  totalCashBuffer,
  type BankAccount,
} from "@investment-tracker/core";
import { AccountList } from "@/features/banking/components/AccountCard";
import {
  AccountForm,
  emptyAccount,
  emptySavingsAccount,
} from "@/features/banking/components/AccountForm";
import {
  OpenBankingCard,
  UploadPathCard,
} from "@/features/banking/components/BankingGuideCards";
import {
  OutflowsCard,
  RecentTransactionsCard,
  SpendByCategoryCard,
} from "@/features/banking/components/BankSpendCards";
import { StatementImportCard } from "@/features/banking/components/StatementImportCard";
import {
  Button,
  InfoTip,
  MetricCard,
  MetricStrip,
  PageHeader,
} from "@/shared/ui";
import { SectionTabs } from "@/shell/SectionTabs";
import { PageLoader } from "@/shared/motion";
import { useAfterPaintCompute } from "@/shared/usePageReady";
import { gbp } from "@/shared/format";
import { IconBank, IconCreditCard, IconLayers, IconWallet } from "@/shared/icons";
import {
  REVEAL_SCROLL_MARGIN,
  revealElement,
  useRevealOnShow,
} from "@/shared/useRevealOnShow";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";

export function AccountsPage() {
  const {
    book,
    getCashflowDedupe,
    isReadOnly,
    upsertAccount,
    removeAccount,
    updateTransaction,
    recategoriseAllTransactions,
    clearTransactions,
    csvImport,
    startCsvImport,
    dismissCsvImport,
  } = useBanking();
  const { book: cashBook, setCashBalance, replaceBook } = useCashflow();

  const [showForm, setShowForm] = useState(false);
  const [formRevealNonce, setFormRevealNonce] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyAccount());
  const [csvAccountId, setCsvAccountId] = useState("");
  const [csvMsg, setCsvMsg] = useState<string | null>(null);
  const [csvErr, setCsvErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLDivElement>(null);
  const formRef = useRevealOnShow(showForm, formRevealNonce);

  function bumpFormReveal() {
    setFormRevealNonce((n) => n + 1);
  }

  const cashBuf = totalCashBuffer(book.accounts);
  const cardDebt = totalCardDebt(book.accounts);
  const savingsAccounts = useMemo(
    () => book.accounts.filter((a) => a.type === "savings"),
    [book.accounts],
  );
  const otherAccounts = useMemo(
    () => book.accounts.filter((a) => a.type !== "savings"),
    [book.accounts],
  );
  const totalSavings = useMemo(
    () =>
      savingsAccounts.reduce((s, a) => s + Math.max(0, a.balance), 0),
    [savingsAccounts],
  );
  const spendHeavy = book.transactions.length > 200;
  const { value: spendView, pending: spendPending } = useAfterPaintCompute(
    () => ({
      outflows: monthlyOutflows(book.transactions).slice(-6),
      byCategory: averageMonthlyByCategory(getCashflowDedupe().kept, {
        dedupeMonzo: false,
      }),
    }),
    [book.transactions, getCashflowDedupe],
    {
      heavy: spendHeavy,
      initial: { outflows: [], byCategory: [] },
    },
  );
  const outflows = spendView.outflows;
  const byCategory = spendView.byCategory;
  const categories = spendCategoryOptions();

  function startAdd() {
    setEditingId(null);
    setForm(emptyAccount());
    setShowForm(true);
    bumpFormReveal();
  }

  function startAddSavings() {
    setEditingId(null);
    setForm(emptySavingsAccount());
    setShowForm(true);
    bumpFormReveal();
  }

  function startEdit(a: BankAccount) {
    setEditingId(a.id);
    setForm({
      label: a.label,
      institution: a.institution ?? "",
      type: a.type,
      person: a.person,
      balance: a.balance,
      includeInCashBuffer: a.includeInCashBuffer,
      aprPct: a.aprPct,
      // Editing is usually a balance update, so the date starts on today.
      asOf: currentDate(),
      notes: a.notes ?? "",
      source: a.source,
    });
    setShowForm(true);
    bumpFormReveal();
  }

  function goImportStatement() {
    revealElement(importRef.current);
  }

  function save() {
    if (isReadOnly || !form.label.trim()) return;
    upsertAccount({
      id: editingId ?? newBankAccountId(),
      label: form.label.trim(),
      institution: form.institution || undefined,
      type: form.type,
      person: form.person,
      balance: form.balance,
      includeInCashBuffer:
        form.type === "credit_card" || form.type === "bnpl"
          ? false
          : form.includeInCashBuffer,
      aprPct: form.aprPct,
      asOf: form.asOf,
      notes: form.notes || undefined,
      source: form.source ?? "manual",
    });
    setShowForm(false);
  }

  function syncCashflowBuffer() {
    if (isReadOnly) return;
    setCashBalance(cashBuf, cashBufferAsOf(book.accounts) ?? currentDate());
    setCsvMsg(
      `Cashflow balance set to ${gbp(cashBuf, 0)} from the accounts marked as cash buffer.`,
    );
  }

  function pushCategoriesToCashflow() {
    if (isReadOnly) return;
    if (book.transactions.length === 0) {
      setCsvErr(
        "No bank transactions yet. Import a statement first, then push categories to Plan.",
      );
      return;
    }
    if (
      !confirm(
        "Replace the Plan lines that came from bank imports with fresh monthly averages? Lines you added by hand stay.",
      )
    ) {
      return;
    }
    // Re-categorise in-memory (Monzo "Income" P2P → Transfers) then average last 12mo
    const refined = categoriseAll(book.transactions, { force: true });
    recategoriseAllTransactions(true); // persist refined categories on bank book
    // Salary, mortgage and subscriptions already forecast as recurring lines
    // must not be averaged into their category a second time.
    const { items, added, replaced } = suggestCashflowFromBank(
      withoutRecurringTransactions(refined),
      cashBook.items,
      {
        replaceAutoOnly: true,
        minMonthly: 5,
        lookbackMonths: 12,
      },
    );
    const nextBook = {
      ...cashBook,
      items,
      cashBalance:
        cashBook.cashBalance > 0 ? cashBook.cashBalance : cashBuf,
      cashBalanceAsOf:
        cashBook.cashBalance > 0
          ? cashBook.cashBalanceAsOf
          : cashBuf > 0
            ? (cashBufferAsOf(book.accounts) ?? currentDate())
            : cashBook.cashBalanceAsOf,
    };
    replaceBook(nextBook);
    setCsvMsg(
      `Plan updated: ${added} lines from the last 12 months of bank activity` +
        ` (${replaced} earlier bank lines replaced; ${refined.length} transactions re-tagged).` +
        (cashBook.cashBalance <= 0 && cashBuf > 0
          ? ` Cash balance set to ${gbp(cashBuf, 0)} from your accounts.`
          : "") +
        ` Open Calendar to review — transfers between family and pots are not income.`,
    );
  }

  function onCsv(file: File) {
    setCsvErr(null);
    setCsvMsg(null);
    if (!csvAccountId) {
      setCsvErr("Choose an account first, then pick the file again.");
      return;
    }
    if (fileRef.current) fileRef.current.value = "";
    startCsvImport(file, csvAccountId);
  }

  return (
    <div>
      <PageHeader
        title="Bank accounts"
        subtitle="Where the household’s cash sits, and what the statements say about spending."
        actions={
          !isReadOnly ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={goImportStatement}
              >
                Import statement
              </Button>
              <Button variant="secondary" size="sm" onClick={startAddSavings}>
                Add savings
              </Button>
              <Button size="sm" onClick={startAdd}>
                Add account
              </Button>
            </>
          ) : undefined
        }
      />

      <SectionTabs section="money" />

      <MetricStrip className="mb-5">
        <MetricCard
          label="Cash buffer"
          value={cashBuf}
          iconTone="accent"
          icon={<IconBank size={16} />}
          info={
            <InfoTip text="Balances on the accounts you have ticked “Count in cash buffer”. Feeds Cashflow and Home net worth." />
          }
          footer="Current and savings accounts marked as buffer"
        />
        <MetricCard
          label="Savings total"
          value={totalSavings}
          iconTone="positive"
          icon={<IconLayers size={16} />}
          footer={`${savingsAccounts.length} savings account${
            savingsAccounts.length === 1 ? "" : "s"
          } · balances typed in by hand`}
        />
        <MetricCard
          label="Card / BNPL debt"
          value={cardDebt}
          iconTone="negative"
          icon={<IconCreditCard size={16} />}
          info={<InfoTip term="bnpl" />}
        />
        <MetricCard
          label="Cashflow balance"
          value={cashBook.cashBalance}
          iconTone="info"
          icon={<IconWallet size={16} />}
          info={
            <InfoTip text="The cash figure Cashflow starts from. Set it from the accounts marked as buffer so both pages agree." />
          }
          footer={
            !isReadOnly ? (
              <Button variant="secondary" size="sm" onClick={syncCashflowBuffer}>
                Set from accounts
              </Button>
            ) : undefined
          }
        />
      </MetricStrip>

      <UploadPathCard />
      <OpenBankingCard />

      {showForm && !isReadOnly ? (
        <div ref={formRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
          <AccountForm
            form={form}
            setForm={setForm}
            editing={editingId != null}
            onSave={save}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      <div className="mb-5 space-y-2">
        <AccountList
          savingsAccounts={savingsAccounts}
          otherAccounts={otherAccounts}
          isReadOnly={isReadOnly}
          onEdit={startEdit}
          onDelete={(a) => {
            if (confirm(`Delete ${a.label}? Its imported transactions go too.`))
              removeAccount(a.id);
          }}
        />
      </div>

      <div ref={importRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
        <StatementImportCard
          isReadOnly={isReadOnly}
          accounts={book.accounts}
          importableAccounts={otherAccounts}
          csvAccountId={csvAccountId}
          onAccountChange={setCsvAccountId}
          csvImport={csvImport}
          onDismissImport={dismissCsvImport}
          onCsv={onCsv}
          fileRef={fileRef}
          message={csvMsg}
          error={csvErr}
        />
      </div>

      {spendPending && spendHeavy ? (
        <div className="mb-5">
          <PageLoader label="Summarising spend" />
        </div>
      ) : book.transactions.length > 0 ? (
        <SpendByCategoryCard
          rows={byCategory}
          isReadOnly={isReadOnly}
          onRerunRules={() => {
            const n = recategoriseAllTransactions(true);
            setCsvMsg(`${n} transactions re-tagged.`);
          }}
          onPushToCashflow={pushCategoriesToCashflow}
        />
      ) : null}

      {outflows.length > 0 ? <OutflowsCard outflows={outflows} /> : null}

      {book.transactions.length > 0 ? (
        <RecentTransactionsCard
          transactions={book.transactions}
          accounts={book.accounts}
          categories={categories}
          isReadOnly={isReadOnly}
          onUpdateTransaction={updateTransaction}
          onClearAll={() => {
            if (
              confirm(
                "Delete every imported bank transaction? Account balances stay.",
              )
            )
              clearTransactions();
          }}
        />
      ) : null}
    </div>
  );
}
