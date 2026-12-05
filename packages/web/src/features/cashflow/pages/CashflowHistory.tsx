import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { PageLoader } from "@/shared/motion";
import { useAfterPaintCompute } from "@/shared/usePageReady";
import { Link, useSearchParams } from "react-router-dom";
import {
  focusFromImport,
  historyLedgerPhase,
  parseFocusParam,
  readLastBankImport,
} from "@/features/banking/lib/bankCsvImport";
import {
  buildTxnSearchIndex,
  dedupeBankTransactionsForCashflow,
  historicMonthlyCashflow,
  searchTxnIndex,
  transactionsForCashflow,
  type BankTransaction,
  type HistoricMonthRow,
} from "@investment-tracker/core";
import { ApplyCategoryModal } from "@/features/cashflow/components/ApplyCategoryModal";
import { CashflowBrowse } from "@/features/cashflow/components/CashflowBrowse";
import {
  FindTransactionsCard,
  ImportPreviewCard,
  SearchResultsCard,
} from "@/features/cashflow/components/CashflowHistoryPanels";
import { CategorySpendCharts } from "@/features/cashflow/components/CategorySpendCharts";
import { SectionTabs } from "@/shell/SectionTabs";
import { createCategoryFromName } from "@/features/cashflow/components/CashflowTxnTable";
import { SankeyPanel } from "@/features/sankey/components/SankeyPanel";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCategories } from "@/features/banking/state/CategoryContext";
import {
  Button,
  EmptyState,
  FilterBar,
  FilterPill,
  IconTile,
  InfoTip,
  MetricCard,
  MetricStrip,
  Money,
  PageHeader,
} from "@/shared/ui";
import { IconBank, IconWallet } from "@/shared/icons";

const TXN_PAGE = 40;

type CategoriesView = "transactions" | "flow";

function parseCategoriesView(raw: string | null): CategoriesView {
  return raw === "flow" || raw === "sankey" ? "flow" : "transactions";
}

function initialHistoryFocus(): { year: string | null; month: string | null } {
  if (typeof window === "undefined") return { year: null, month: null };
  const q = parseFocusParam(
    new URLSearchParams(window.location.search).get("focus"),
  );
  if (q) return q;
  const last = readLastBankImport();
  if (!last) return { year: null, month: null };
  const focus = focusFromImport(last.from, last.to);
  return focus ?? { year: null, month: null };
}

export function CashflowHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const categoriesView = parseCategoriesView(searchParams.get("view"));
  const {
    book,
    getCashflowDedupe,
    isReadOnly,
    removeTransaction,
    replaceTransactions,
    recategoriseAllTransactions,
  } = useBanking();
  const { categoryNames, upsertCategory } = useCategories();
  const lastImport = useMemo(() => readLastBankImport(), [book.transactions]);

  function setCategoriesView(next: CategoriesView) {
    setSearchParams(
      (prev) => {
        const sp = new URLSearchParams(prev);
        if (next === "flow") sp.set("view", "flow");
        else sp.delete("view");
        return sp;
      },
      { replace: true },
    );
  }

  const [accountFilter, setAccountFilter] = useState("");
  const [year, setYear] = useState<string | null>(
    () =>
      parseFocusParam(searchParams.get("focus"))?.year ??
      initialHistoryFocus().year,
  );
  const [month, setMonth] = useState<string | null>(
    () =>
      parseFocusParam(searchParams.get("focus"))?.month ??
      initialHistoryFocus().month,
  );
  const [category, setCategory] = useState<string | null>(null);
  const [txnPage, setTxnPage] = useState(0);
  /**
   * Free-text search: input updates immediately; deferredQuery drives the
   * heavy filter so typing stays smooth on large ledgers.
   */
  const [searchInput, setSearchInput] = useState("");
  /** Results lag slightly so the input never blocks on a full-ledger scan. */
  const deferredSearch = useDeferredValue(searchInput);
  const [searchPage, setSearchPage] = useState(0);
  /** When false (default), hide Monzo card/Flex twin duplicates from lists. */
  const [showFlexTwins, setShowFlexTwins] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [applyDraft, setApplyDraft] = useState<{
    source: BankTransaction;
    nextCategory: string;
  } | null>(null);

  const categories = categoryNames;
  const accountById = useMemo(() => {
    const m = new Map(book.accounts.map((a) => [a.id, a]));
    return m;
  }, [book.accounts]);

  /** Scope base list by account only (cheap). */
  const accountScoped = useMemo(() => {
    if (!accountFilter) return book.transactions;
    return book.transactions.filter((t) => t.accountId === accountFilter);
  }, [book.transactions, accountFilter]);

  /**
   * Collapse Monzo card + Flex twins (e.g. "Amazon" and "Amazon · £52 left to pay").
   * Used for history totals, search, and tables unless user opts to show twins.
   */
  const ledgerHeavy = accountScoped.length > 200;
  const { value: monzoDedupe, pending: ledgerPending } = useAfterPaintCompute(
    () =>
      accountFilter
        ? dedupeBankTransactionsForCashflow(accountScoped)
        : getCashflowDedupe(),
    [accountFilter, accountScoped, getCashflowDedupe],
    {
      heavy: ledgerHeavy,
      initial: {
        kept: [] as BankTransaction[],
        suppressed: [] as BankTransaction[],
        financing: [] as BankTransaction[],
      },
    },
  );
  /**
   * The dedupe re-runs after every categorise / delete. Only the very first
   * run may replace the page with the loader: swapping the list for a
   * skeleton mid-review collapses the document and throws the phone back to
   * the top, so later refreshes keep the previous list on screen.
   */
  const [ledgerSettled, setLedgerSettled] = useState(false);
  useEffect(() => {
    if (!ledgerPending) setLedgerSettled(true);
  }, [ledgerPending]);
  const ledgerBooting = ledgerPending && !ledgerSettled;
  const suppressedIds = useMemo(
    () => new Set(monzoDedupe.suppressed.map((t) => t.id)),
    [monzoDedupe.suppressed],
  );
  const modellingTxns = useMemo(
    () => (showFlexTwins ? accountScoped : monzoDedupe.kept),
    [showFlexTwins, accountScoped, monzoDedupe.kept],
  );

  /** Precompute lowercase fields once per ledger/account filter (not per keystroke). */
  const wantSearchIndex = searchInput.trim().length > 0;
  const searchIndex = useMemo(() => {
    if (ledgerBooting || !wantSearchIndex) return [];
    return buildTxnSearchIndex(modellingTxns, (id) => {
      const a = accountById.get(id);
      return a
        ? `${a.label}${a.institution ? ` ${a.institution}` : ""}`
        : "";
    });
  }, [ledgerBooting, wantSearchIndex, modellingTxns, accountById]);

  /** Input has text (switch UI to search mode immediately). */
  const searchUiActive = searchInput.trim().length > 0;
  /** Deferred query has text (results catch up without blocking keys). */
  const searchQueryActive = deferredSearch.trim().length > 0;
  const searchStale = searchInput.trim() !== deferredSearch.trim();

  /** Years present in data (newest first) — no full historic compute. */
  const years = useMemo(() => {
    if (searchUiActive) return [] as string[];
    const set = new Set<string>();
    for (const t of modellingTxns) {
      const y = t.date.slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [modellingTxns, searchUiActive]);

  const activeYear = year && years.includes(year) ? year : years[0] ?? null;

  /** Txns for selected year (already modelling-deduped). Skip while searching. */
  const yearTxns = useMemo(() => {
    if (searchUiActive || !activeYear) return [] as BankTransaction[];
    return modellingTxns.filter((t) => t.date.startsWith(activeYear));
  }, [modellingTxns, activeYear, searchUiActive]);

  /**
   * Year slice for month table — already flex-deduped via modellingTxns.
   * Extra pass keeps financing exclusions consistent.
   */
  const yearDeduped = useMemo(() => {
    if (searchUiActive || yearTxns.length === 0) return [] as BankTransaction[];
    return showFlexTwins
      ? transactionsForCashflow(yearTxns)
      : yearTxns;
  }, [yearTxns, searchUiActive, showFlexTwins]);

  const yearHistory = useMemo(() => {
    if (searchUiActive || yearDeduped.length === 0) {
      return {
        months: [] as HistoricMonthRow[],
        totalIncome: 0,
        totalSpend: 0,
        avgIncome: 0,
        avgSpend: 0,
        avgNet: 0,
        monthCount: 0,
        txnCount: 0,
      };
    }
    return historicMonthlyCashflow(yearDeduped, { dedupeMonzo: false });
  }, [yearDeduped, searchUiActive]);

  /** Light global KPIs without expanding every month UI. */
  const globalKpis = useMemo(() => {
    return {
      txnCount: accountScoped.length,
      modellingCount: modellingTxns.length,
      twinCount: monzoDedupe.suppressed.length,
      yearCount: years.length,
    };
  }, [
    accountScoped.length,
    modellingTxns.length,
    monzoDedupe.suppressed.length,
    years.length,
  ]);

  const activeMonth =
    month && yearHistory.months.some((m) => m.month === month)
      ? month
      : (yearHistory.months[0]?.month ?? null);

  const monthRow: HistoricMonthRow | null = useMemo(() => {
    if (!activeMonth) return null;
    return yearHistory.months.find((m) => m.month === activeMonth) ?? null;
  }, [yearHistory.months, activeMonth]);

  const monthTxns = useMemo(() => {
    if (!activeMonth) return [] as BankTransaction[];
    return yearDeduped
      .filter((t) => t.date.startsWith(activeMonth))
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [yearDeduped, activeMonth]);

  const categoryTxns = useMemo(() => {
    if (!category) return [] as BankTransaction[];
    return monthTxns.filter((t) => (t.category ?? "Other") === category);
  }, [monthTxns, category]);

  const ledgerPhase = historyLedgerPhase({
    storedCount: book.transactions.length,
    pending: ledgerBooting,
    kept: monzoDedupe.kept.length,
    suppressed: monzoDedupe.suppressed.length,
    financing: monzoDedupe.financing.length,
  });

  const importPreview = useMemo(() => {
    if (!lastImport || lastImport.added <= 0) return [] as BankTransaction[];
    const byFile = lastImport.fileName
      ? book.transactions.filter((t) => t.sourceFile === lastImport.fileName)
      : [];
    const pool = byFile.length
      ? byFile
      : book.transactions.filter((t) => t.accountId === lastImport.accountId);
    return pool
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
      .slice(0, 8);
  }, [lastImport, book.transactions]);

  const txnPageCount = Math.max(1, Math.ceil(categoryTxns.length / TXN_PAGE));
  const safeTxnPage = Math.min(txnPage, txnPageCount - 1);
  const pageTxns = categoryTxns.slice(
    safeTxnPage * TXN_PAGE,
    safeTxnPage * TXN_PAGE + TXN_PAGE,
  );

  const searchHits = useMemo(() => {
    if (!searchQueryActive) return [] as BankTransaction[];
    return searchTxnIndex(searchIndex, deferredSearch);
  }, [searchQueryActive, searchIndex, deferredSearch]);

  const searchPageCount = Math.max(1, Math.ceil(searchHits.length / TXN_PAGE));
  const safeSearchPage = Math.min(searchPage, searchPageCount - 1);
  const searchPageTxns = searchHits.slice(
    safeSearchPage * TXN_PAGE,
    safeSearchPage * TXN_PAGE + TXN_PAGE,
  );

  function selectYear(y: string) {
    setYear(y);
    setMonth(null);
    setCategory(null);
    setTxnPage(0);
  }

  function selectMonth(m: string) {
    setMonth(m);
    setCategory(null);
    setTxnPage(0);
  }

  function selectCategory(c: string) {
    setCategory(c);
    setTxnPage(0);
  }

  function clearSearch() {
    setSearchInput("");
    setSearchPage(0);
  }

  function onCreateCategory(name: string) {
    upsertCategory(createCategoryFromName(name));
  }

  function onCategoryChange(
    t: BankTransaction,
    next: string,
    meta?: { created?: boolean },
  ) {
    if (isReadOnly) return;
    const clean = next.trim();
    if (!clean) return;
    if (meta?.created) {
      onCreateCategory(clean);
    }
    if ((t.category ?? "Other") === clean) return;
    // Open preview modal — never silent single-txn only
    setApplyDraft({ source: t, nextCategory: clean });
  }

  function onDelete(t: BankTransaction) {
    if (isReadOnly) return;
    if (
      !confirm(
        `Delete “${t.description}”? It disappears from history and from the month totals.`,
      )
    )
      return;
    removeTransaction(t.id);
    setMsg("Transaction deleted");
  }

  return (
    <div>
      <PageHeader
        title="Categories"
        subtitle={
          categoriesView === "flow"
            ? "How income moved into spending this month."
            : "Search statements, review each month, and fix what went where."
        }
        actions={
          categoriesView === "flow" ? null : (
            <>
              <Link to="/settings/categories">
                <Button variant="secondary" size="sm">
                  Manage categories
                </Button>
              </Link>
              <Link to="/accounts">
                <Button variant="secondary" size="sm">
                  Upload statement
                </Button>
              </Link>
            </>
          )
        }
      />

      {applyDraft ? (
        <ApplyCategoryModal
          source={applyDraft.source}
          nextCategory={applyDraft.nextCategory}
          allTxns={book.transactions}
          accountLabel={(id) => accountById.get(id)?.label ?? "Unknown"}
          onCancel={() => setApplyDraft(null)}
          onApplied={(m) => {
            setMsg(m);
            setApplyDraft(null);
          }}
          persistTxns={replaceTransactions}
        />
      ) : null}

      <SectionTabs section="money" />

      <FilterBar segmented className="mb-4 sm:gap-1">
        <FilterPill
          active={categoriesView === "transactions"}
          onClick={() => setCategoriesView("transactions")}
          data-categories-view="transactions"
        >
          Transactions
        </FilterPill>
        <FilterPill
          active={categoriesView === "flow"}
          onClick={() => setCategoriesView("flow")}
          data-categories-view="flow"
        >
          Monthly flow
        </FilterPill>
      </FilterBar>

      {categoriesView === "flow" ? (
        <SankeyPanel />
      ) : lastImport && lastImport.added > 0 && importPreview.length > 0 ? (
        <ImportPreviewCard lastImport={lastImport} txns={importPreview} />
      ) : null}

      {categoriesView === "flow" ? null : ledgerPhase === "empty" ? (
        <EmptyState
          icon={
            <IconTile tone="accent">
              <IconBank size={16} />
            </IconTile>
          }
          title="No bank transactions yet"
          description="Upload a statement on Bank accounts to browse months by category."
          action={
            <Link to="/accounts">
              <Button>Open accounts</Button>
            </Link>
          }
        />
      ) : ledgerPhase === "preparing" ? (
        <PageLoader
          label={
            lastImport && lastImport.added > 0
              ? "Showing your new statement"
              : "Preparing cashflow"
          }
        />
      ) : (
        <>
          {!searchUiActive ? (
            <CashflowBrowse
              years={years}
              activeYear={activeYear}
              onSelectYear={selectYear}
              months={yearHistory.months}
              activeMonth={activeMonth}
              onSelectMonth={selectMonth}
              monthRow={monthRow}
              category={category}
              onSelectCategory={selectCategory}
              onClearCategory={() => {
                setCategory(null);
                setTxnPage(0);
              }}
              categoryTxns={categoryTxns}
              pageTxns={pageTxns}
              txnPage={safeTxnPage}
              txnPageCount={txnPageCount}
              onTxnPage={setTxnPage}
              accountById={accountById}
              categories={categories}
              isReadOnly={isReadOnly}
              suppressedIds={suppressedIds}
              onCategoryChange={onCategoryChange}
              onCreateCategory={onCreateCategory}
              onDelete={onDelete}
              monthPreviewTxns={monthTxns.slice(0, 6)}
            />
          ) : null}

          <MetricStrip className="mb-5">
            <MetricCard
              label={showFlexTwins ? "All transactions" : "Transactions counted"}
              info={
                <InfoTip text="Monzo lists a Flex purchase twice — once on the card and once as “left to pay”. Only one copy is counted unless you show the twins." />
              }
              value={
                <span className="text-2xl font-semibold tabular tracking-tight">
                  {globalKpis.modellingCount.toLocaleString()}
                </span>
              }
              iconTone="neutral"
              icon={<IconBank size={16} />}
              footer={
                `${globalKpis.txnCount.toLocaleString()} stored` +
                (globalKpis.twinCount > 0
                  ? ` · ${globalKpis.twinCount} Flex twin${
                      globalKpis.twinCount === 1 ? "" : "s"
                    } hidden`
                  : "") +
                (accountFilter ? " · one account" : "")
              }
            />
            <MetricCard
              label="Average income /mo"
              value={yearHistory.avgIncome}
              iconTone="positive"
              icon={<IconWallet size={16} />}
              footer={`${activeYear ?? "—"} · ${yearHistory.monthCount} month${
                yearHistory.monthCount === 1 ? "" : "s"
              }`}
            />
            <MetricCard
              label="Average spend /mo"
              value={yearHistory.avgSpend}
              iconTone="negative"
              icon={<IconWallet size={16} />}
              footer={`${activeYear ?? "—"} · ${yearHistory.monthCount} month${
                yearHistory.monthCount === 1 ? "" : "s"
              }`}
            />
            <MetricCard
              label="Average net /mo"
              info={
                <InfoTip text="Income minus spending, averaged over the months shown. Transfers between your own accounts are left out." />
              }
              value={<Money value={yearHistory.avgNet} size="lg" signed />}
              iconTone={yearHistory.avgNet < 0 ? "negative" : "positive"}
              icon={<IconWallet size={16} />}
              footer={`${activeYear ?? "—"} · transfers left out`}
            />
          </MetricStrip>

          <FindTransactionsCard
            accounts={book.accounts}
            accountFilter={accountFilter}
            onAccountFilter={(id) => {
              setAccountFilter(id);
              setYear(null);
              setMonth(null);
              setCategory(null);
              setTxnPage(0);
              setSearchPage(0);
            }}
            searchInput={searchInput}
            onSearchInput={(value) => {
              setSearchInput(value);
              setSearchPage(0);
            }}
            onClearSearch={clearSearch}
            showFlexTwins={showFlexTwins}
            onShowFlexTwins={setShowFlexTwins}
            twinCount={globalKpis.twinCount}
            searchStale={searchStale}
            isReadOnly={isReadOnly}
            onRerunRules={() => {
              const n = recategoriseAllTransactions(true);
              setMsg(`Category rules applied to ${n} transactions`);
            }}
            msg={msg}
          />

          {searchUiActive ? (
            <SearchResultsCard
              query={deferredSearch.trim()}
              queryActive={searchQueryActive}
              stale={searchStale}
              hits={searchHits}
              pageTxns={searchPageTxns}
              page={safeSearchPage}
              pageCount={searchPageCount}
              pageSize={TXN_PAGE}
              onPage={setSearchPage}
              onBack={clearSearch}
              accountById={accountById}
              categories={categories}
              isReadOnly={isReadOnly}
              suppressedIds={suppressedIds}
              onCategoryChange={onCategoryChange}
              onCreateCategory={onCreateCategory}
              onDelete={onDelete}
            />
          ) : null}

          {!searchUiActive ? (
            <CategorySpendCharts
              months={yearHistory.months}
              activeMonth={activeMonth}
              focusCategory={category}
              onSelectCategory={selectCategory}
              onSelectMonth={selectMonth}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

