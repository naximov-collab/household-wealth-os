import {
  addMonths,
  cashRunwayMonths,
  currentDate,
  currentMonth,
  daysInMonth,
  emergencyFundTarget,
  monthlyDiscretionaryForMonth,
  monthlyEssentials,
  monthlyEssentialsForMonth,
  monthlyIncomeForMonth,
  plannedDayInMonth,
  regularMonthlyAmountForMonth,
  scheduledHitInMonth,
  type CashflowBook,
  type CashflowItem,
  type CashflowKind,
  type MonthlyFlow,
  type ScenarioInput,
  type ScenarioResult,
} from "./cashflow";
import { round2 } from "./money";

/**
 * Project cash balance over N months.
 * Regular run-rate every month + scheduled spikes (once / annual-in-month).
 */
export function projectCashPath(args: {
  book: CashflowBook;
  months?: number;
  startMonth?: string;
  /** Extra cash outflows by YYYY-MM (scenario engine) */
  oneOffSpend?: Record<string, number>;
  /** Extra monthly outflow from a given month (inclusive); `months` bounds the run (e.g. loan term) */
  recurringExtraFrom?: { month: string; amount: number; months?: number };
  /**
   * YYYY-MM-DD the cash balance is good for (defaults to today). When it falls
   * inside the first projected month, only that month's remaining regular
   * flows are added — the balance already holds what has cleared.
   */
  asOf?: string;
}): MonthlyFlow[] {
  const horizon = args.months ?? 12;
  const start = args.startMonth ?? currentMonth();
  const extraOut: Record<string, number> = { ...(args.oneOffSpend ?? {}) };
  const asOf = args.asOf ?? currentDate();
  const asOfDay = asOf.startsWith(start) ? Number(asOf.slice(8, 10)) : 0;

  let bal = args.book.cashBalance;
  const path: MonthlyFlow[] = [];
  const recurring = args.recurringExtraFrom;
  const recurringEnd =
    recurring && recurring.months != null
      ? addMonths(recurring.month, Math.max(0, recurring.months))
      : undefined;

  for (let i = 0; i < horizon; i++) {
    const month = addMonths(start, i);
    const partial = i === 0 && asOfDay > 0;
    const baseIncome = partial
      ? remainingRegularForMonth(args.book.items, "income", month, asOfDay)
      : monthlyIncomeForMonth(args.book.items, month);
    const baseEssentials = partial
      ? remainingRegularForMonth(args.book.items, "bill", month, asOfDay)
      : monthlyEssentialsForMonth(args.book.items, month);
    const baseDisc = partial
      ? remainingRegularForMonth(args.book.items, "discretionary", month, asOfDay)
      : monthlyDiscretionaryForMonth(args.book.items, month);
    let schedIn = 0;
    let essSched = 0;
    let discSched = 0;
    const events: string[] = [];

    for (const item of args.book.items) {
      const hit = scheduledHitInMonth(item, month);
      if (hit.income > 0) {
        schedIn += hit.income;
        if (hit.label) events.push(`+ ${hit.label}`);
      }
      if (hit.expense > 0) {
        if (item.kind === "bill") essSched += hit.expense;
        else discSched += hit.expense;
        if (hit.label) events.push(`− ${hit.label}`);
      }
    }

    let extra = extraOut[month] ?? 0;
    if (
      recurring &&
      month >= recurring.month &&
      (recurringEnd === undefined || month < recurringEnd)
    ) {
      extra += recurring.amount;
    }
    if (extra > 0) events.push("− Extra spend (scenario)");

    const income = round2(baseIncome + schedIn);
    const essentials = round2(baseEssentials + essSched);
    const discretionary = round2(baseDisc + discSched + extra);
    const net = round2(income - essentials - discretionary);
    bal = round2(bal + net);

    path.push({
      month,
      income,
      essentials,
      discretionary,
      scheduledIncome: round2(schedIn),
      scheduledExpense: round2(essSched + discSched),
      net,
      balanceEnd: bal,
      events,
    });
  }
  return path;
}

/** Standard loan payment (monthly). */
export function loanPayment(
  principal: number,
  aprPct: number,
  termMonths: number,
): number {
  if (principal <= 0 || termMonths <= 0) return 0;
  const r = aprPct / 100 / 12;
  if (r <= 0) return round2(principal / termMonths);
  const pmt =
    (principal * r * Math.pow(1 + r, termMonths)) /
    (Math.pow(1 + r, termMonths) - 1);
  return round2(pmt);
}

export function totalLoanInterest(
  principal: number,
  aprPct: number,
  termMonths: number,
): number {
  const pmt = loanPayment(principal, aprPct, termMonths);
  return round2(pmt * termMonths - principal);
}

export function runSpendScenario(
  book: CashflowBook,
  input: ScenarioInput,
  horizonMonths = 18,
  opts: { asOf?: string } = {},
): ScenarioResult {
  const essentials = monthlyEssentials(book.items);
  const emergencyTarget = emergencyFundTarget(
    essentials,
    book.emergencyMonthsTarget,
  );

  const start = currentMonth();
  const baseline = projectCashPath({
    book,
    months: horizonMonths,
    startMonth: start,
    asOf: opts.asOf,
  });

  // A month that has already passed cannot be projected — buy now instead of
  // silently dropping the purchase from the path.
  let spendMonth = input.whenMonth || start;
  if (spendMonth < start) spendMonth = start;
  const oneOff: Record<string, number> = {};
  let recurring: { month: string; amount: number; months: number } | undefined;
  let totalInterest = 0;
  let monthlyPayment = 0;
  const funding = input.funding;

  if (input.funding === "delay") {
    const delay = Math.max(0, input.delayMonths ?? 6);
    spendMonth = addMonths(spendMonth, delay);
    oneOff[spendMonth] = input.amount;
  } else if (input.funding === "cash") {
    oneOff[spendMonth] = input.amount;
  } else if (input.funding === "card" || input.funding === "loan") {
    const apr = input.aprPct ?? (input.funding === "card" ? 19.9 : 7.9);
    const term = input.termMonths ?? (input.funding === "card" ? 12 : 36);
    monthlyPayment = loanPayment(input.amount, apr, term);
    totalInterest = totalLoanInterest(input.amount, apr, term);
    recurring = { month: spendMonth, amount: monthlyPayment, months: term };
  }

  const afterPath = projectCashPath({
    book,
    months: horizonMonths,
    startMonth: start,
    oneOffSpend: oneOff,
    recurringExtraFrom: recurring,
    asOf: opts.asOf,
  });

  // Before and after are both read at the end of the purchase month, so the
  // difference is the purchase alone — not that month's ordinary income.
  const endBal =
    afterPath[afterPath.length - 1]?.balanceEnd ?? book.cashBalance;
  const impactIdx = afterPath.findIndex((p) => p.month >= spendMonth);
  const balAfterImpact =
    impactIdx >= 0 ? afterPath[impactIdx].balanceEnd : endBal;
  const balBeforeImpact =
    impactIdx >= 0
      ? baseline[impactIdx].balanceEnd
      : (baseline[baseline.length - 1]?.balanceEnd ?? book.cashBalance);
  const runwayBefore = cashRunwayMonths(balBeforeImpact, essentials);
  const runwayAfter = cashRunwayMonths(balAfterImpact, essentials);
  const emergencyOkBefore = balBeforeImpact >= emergencyTarget;
  const emergencyOkAfter = balAfterImpact >= emergencyTarget;

  const cashPath = afterPath.map((p) => ({
    month: p.month,
    balance: p.balanceEnd,
  }));

  return {
    narrative: buildNarrative({
      input,
      spendMonth,
      runwayBefore,
      runwayAfter,
      emergencyOkBefore,
      emergencyOkAfter,
      emergencyTarget,
      totalInterest,
      monthlyPayment,
      funding,
    }),
    cashPath,
    runwayMonthsBefore: runwayBefore,
    runwayMonthsAfter: runwayAfter,
    emergencyOkBefore,
    emergencyOkAfter,
    totalInterest,
    monthlyPayment,
    funding,
    label: input.label,
  };
}

function buildNarrative(args: {
  input: ScenarioInput;
  spendMonth: string;
  runwayBefore: number;
  runwayAfter: number;
  emergencyOkBefore: boolean;
  emergencyOkAfter: boolean;
  emergencyTarget: number;
  totalInterest: number;
  monthlyPayment: number;
  funding: ScenarioInput["funding"];
}): string {
  const parts: string[] = [];
  const amt = `£${Math.round(args.input.amount).toLocaleString("en-GB")}`;
  parts.push(
    `${args.input.label || "Purchase"} of ${amt} via ${args.funding}${
      args.funding === "delay"
        ? ` (buy ${args.spendMonth})`
        : ` in ${args.spendMonth}`
    }.`,
  );
  parts.push(
    `Cash runway ${args.runwayBefore.toFixed(1)} → ${args.runwayAfter.toFixed(1)} months of essentials.`,
  );
  if (args.monthlyPayment > 0) {
    parts.push(
      `About £${Math.round(args.monthlyPayment).toLocaleString("en-GB")}/mo payment; total interest ~£${Math.round(args.totalInterest).toLocaleString("en-GB")}.`,
    );
  }
  if (args.emergencyOkBefore && !args.emergencyOkAfter) {
    parts.push(
      `Would dip below your emergency target (~£${Math.round(args.emergencyTarget).toLocaleString("en-GB")}).`,
    );
  } else if (args.emergencyOkAfter) {
    parts.push("Emergency fund target still OK after this.");
  }
  return parts.join(" ");
}

/**
 * Share of a regular line still to come after `todayDay` in `month`.
 * Bank-recurring lines with a known day are all-or-nothing on that day;
 * everything else is spread evenly across the month.
 */
function regularRemainingShare(
  item: CashflowItem,
  month: string,
  todayDay: number,
): number {
  const days = daysInMonth(month);
  if (days <= 0) return 1;
  const clamped = Math.max(0, Math.min(days, todayDay));
  if ((item.notes ?? "").includes("bank-auto · recurring")) {
    const day = plannedDayInMonth(item, month);
    if (day != null) return day > clamped ? 1 : 0;
  }
  return (days - clamped) / days;
}

/** Regular flows of `kind` still ahead in the month the balance was seen. */
function remainingRegularForMonth(
  items: CashflowItem[],
  kind: CashflowKind,
  month: string,
  todayDay: number,
): number {
  return round2(
    items
      .filter((i) => i.kind === kind)
      .reduce(
        (s, i) =>
          s +
          regularMonthlyAmountForMonth(i, month) *
            regularRemainingShare(i, month, todayDay),
        0,
      ),
  );
}
