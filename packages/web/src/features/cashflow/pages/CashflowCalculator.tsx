import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  buildCashflowTimeline,
  currentDate,
  currentMonth,
  historicDailyCashflow,
  historicMonthlyCashflow,
  historicStatementMonths,
  resolveLiquidSavings,
  plannedEventsForMonth,
  statementCoverageCut,
  type BankTransaction,
} from "@investment-tracker/core";
import { parseFocusParam } from "@/features/banking/lib/bankCsvImport";
import { CashflowCalendar } from "@/features/cashflow/components/CashflowCalendar";
import { SectionTabs } from "@/shell/SectionTabs";
import { yearDayHeat } from "@/features/cashflow/lib/calendarHeat";
import { buildMonthDayCells, type CalendarZoom } from "@/features/cashflow/lib/calendarModel";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { PageLoader } from "@/shared/motion";
import { useAfterPaintCompute } from "@/shared/usePageReady";
import {
  Button,
  EmptyState,
  IconTile,
  PageHeader,
} from "@/shared/ui";
import { IconBank, IconWallet } from "@/shared/icons";

function initialFocus(): { month: string | null; date: string | null } {
  if (typeof window === "undefined") return { month: null, date: null };
  const raw = new URLSearchParams(window.location.search).get("focus");
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { month: raw.slice(0, 7), date: raw };
  }
  const q = parseFocusParam(raw);
  if (q?.month) return { month: q.month, date: null };
  // Phones open on this month: the twelve-month grid is too small to read at 390px.
  if (window.matchMedia("(max-width: 767px)").matches) {
    return { month: currentMonth(), date: null };
  }
  return { month: null, date: null };
}

export function CashflowCalculatorPage() {
  const { isDemo } = useAppMode();
  const [searchParams] = useSearchParams();
  const { getCashflowDedupe, book: bankBook } = useBanking();
  const { book, retireCoveredPlans, syncRecurringFromBank } = useCashflow();
  const start = initialFocus();
  const urlFocus = parseFocusParam(searchParams.get("focus"));

  const [zoom, setZoom] = useState<CalendarZoom>(() =>
    start.date ? "day" : start.month || urlFocus?.month ? "month" : "year",
  );
  const [focusedMonth, setFocusedMonth] = useState<string | null>(
    () => start.month ?? urlFocus?.month ?? null,
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => start.date,
  );

  const stored = bankBook.transactions.length;
  const { value: dedupe, pending } = useAfterPaintCompute(
    () => getCashflowDedupe(),
    [getCashflowDedupe, bankBook.transactions],
    {
      heavy: stored > 200,
      initial: {
        kept: [] as BankTransaction[],
        suppressed: [] as BankTransaction[],
        financing: [] as BankTransaction[],
      },
    },
  );

  const historic = useMemo(
    () =>
      pending
        ? { months: [], avgNet: 0, monthCount: 0, txnCount: 0 }
        : historicMonthlyCashflow(dedupe.kept, { dedupeMonzo: false }),
    [pending, dedupe.kept],
  );

  const coveredMonths = useMemo(
    () => new Set(historicStatementMonths(historic.months)),
    [historic.months],
  );
  // Newest statement row: that month is covered only up to this day, so the
  // plan for the rest of it stays on the grid.
  const statementCut = useMemo(() => {
    const cut = statementCoverageCut(historic.months);
    const today = currentDate();
    return cut && cut > today ? today : cut;
  }, [historic.months]);

  useEffect(() => {
    if (pending || isDemo) return;
    retireCoveredPlans(dedupe.kept);
    syncRecurringFromBank(dedupe.kept);
  }, [pending, isDemo, dedupe.kept, retireCoveredPlans, syncRecurringFromBank]);

  const savings = useMemo(
    () =>
      resolveLiquidSavings(
        book.cashBalance,
        bankBook.accounts,
        book.cashBalanceAsOf,
      ),
    [book.cashBalance, book.cashBalanceAsOf, bankBook.accounts],
  );

  const timeline = useMemo(
    () =>
      buildCashflowTimeline({
        historicMonths: historic.months,
        items: book.items,
        horizonMonths: 24,
        todayDate: currentDate(),
        savingsBaseline: savings.baseline,
        savingsAsOf: savings.asOf,
      }),
    [historic.months, book.items, savings],
  );

  const activeMonth =
    focusedMonth && timeline.some((m) => m.month === focusedMonth)
      ? focusedMonth
      : (timeline.find((m) => m.month === currentMonth())?.month ??
        [...timeline].reverse().find((m) => m.source !== "forecast")?.month ??
        timeline[0]?.month ??
        null);

  const monthTxns = useMemo(() => {
    if (zoom === "year" || !activeMonth || pending) return [] as BankTransaction[];
    return dedupe.kept.filter((t) => t.date.startsWith(activeMonth));
  }, [zoom, activeMonth, pending, dedupe.kept]);

  const historicDays = useMemo(() => {
    if (zoom === "year" || !activeMonth) return [];
    return historicDailyCashflow(monthTxns, activeMonth, {
      dedupeMonzo: false,
    });
  }, [zoom, activeMonth, monthTxns]);

  const monthEvents = useMemo(
    () =>
      activeMonth
        ? plannedEventsForMonth(book.items, activeMonth, coveredMonths, statementCut)
        : [],
    [book.items, activeMonth, coveredMonths, statementCut],
  );

  const dayCells = useMemo(
    () =>
      activeMonth && zoom !== "year"
        ? buildMonthDayCells({
            month: activeMonth,
            historicDays,
            events: monthEvents,
          })
        : [],
    [activeMonth, zoom, historicDays, monthEvents],
  );

  const year = (activeMonth ?? timeline[0]?.month ?? "").slice(0, 4);
  const yearHeat = useMemo(
    () =>
      zoom === "year" && year && !pending
        ? yearDayHeat(dedupe.kept, book.items, year, statementCut)
        : undefined,
    [zoom, year, pending, dedupe.kept, book.items, statementCut],
  );

  const dayTxns = useMemo(() => {
    if (!selectedDate) return [] as BankTransaction[];
    return monthTxns
      .filter((t) => t.date.startsWith(selectedDate))
      .slice()
      .sort((a, b) => b.amount - a.amount);
  }, [selectedDate, monthTxns]);

  const dayEvents = useMemo(() => {
    if (!selectedDate) return [];
    const day = Number(selectedDate.slice(8, 10));
    return monthEvents.filter((e) => e.day === day);
  }, [selectedDate, monthEvents]);

  const onZoom = useCallback((z: CalendarZoom) => {
    setZoom(z);
    if (z === "year") setSelectedDate(null);
  }, []);

  const onFocusMonth = useCallback((month: string) => {
    setFocusedMonth(month);
    setSelectedDate(null);
  }, []);

  const onSelectDate = useCallback((date: string) => {
    setSelectedDate(date);
    setFocusedMonth(date.slice(0, 7));
  }, []);

  const empty = !pending && timeline.length === 0;

  return (
    <div>
      <PageHeader title="Calendar" />

      <SectionTabs section="money" />

      {pending && stored > 0 ? (
        <PageLoader label="Preparing cashflow" />
      ) : empty ? (
        <EmptyState
          icon={
            <IconTile tone="accent">
              <IconBank size={16} />
            </IconTile>
          }
          title="No cash movements yet"
          description="Upload a bank statement or add regular income on Plan to fill the calendar."
          action={
            <div className="flex flex-wrap gap-2">
              <Link to="/accounts">
                <Button>Upload statement</Button>
              </Link>
              <Link to="/cashflow/forecast">
                <Button variant="secondary">Open plan</Button>
              </Link>
            </div>
          }
        />
      ) : (
        <CashflowCalendar
          months={timeline}
          focusedMonth={activeMonth}
          zoom={zoom}
          onZoom={onZoom}
          onFocusMonth={onFocusMonth}
          dayCells={dayCells}
          yearHeat={yearHeat}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
          dayTxns={dayTxns}
          dayEvents={dayEvents}
        />
      )}

      {!empty && !pending ? (
        <p className="text-xs text-[var(--color-muted)]">
          <IconWallet size={12} className="mr-1 inline" />
          {historic.monthCount} month{historic.monthCount === 1 ? "" : "s"} from
          statements · {timeline.length} months on the timeline · transfers
          between household accounts stay out of the net · upload statements on{" "}
          <Link
            className="font-semibold text-[var(--color-accent)] underline"
            to="/accounts"
          >
            Accounts
          </Link>{" "}
          · fix categories in{" "}
          <Link
            className="font-semibold text-[var(--color-accent)] underline"
            to="/cashflow/history"
          >
            Categories
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
