/**
 * Historic month-by-month cashflow from imported bank transactions.
 * Pure compute — used by Cashflow History UI (not the forward forecast).
 */

import {
  transactionsForCashflow,
  type BankTransaction,
} from "./banking";
import { categoriseTransaction } from "./categoriseSpend";
import { round2 } from "./money";

const TRANSFER_LIKE = new Set([
  "Transfers",
  "Investments",
  "Savings",
  "Finances",
  "Finance",
  "Missing",
]);

export type HistoricCategoryBucket = {
  category: string;
  /** Signed: +in, −out (absolute spend is |amount| when amount < 0) */
  amount: number;
  count: number;
  /** income | spend | transfer */
  role: "income" | "spend" | "transfer";
};

export type HistoricMonthRow = {
  month: string; // YYYY-MM
  /** True salary / income-other inflows */
  income: number;
  /** Absolute merchant outflows (excludes transfer-like) */
  spend: number;
  /** income − spend (operating net; transfers excluded) */
  net: number;
  transferIn: number;
  transferOut: number;
  txnCount: number;
  byCategory: HistoricCategoryBucket[];
  /** Transaction ids in this month (cashflow-deduped set) */
  transactionIds: string[];
  /** Newest statement row in the month (YYYY-MM-DD) — how far the statement reaches. */
  lastDate?: string;
};

export type HistoricCashflowSummary = {
  months: HistoricMonthRow[];
  totalIncome: number;
  totalSpend: number;
  avgIncome: number;
  avgSpend: number;
  avgNet: number;
  monthCount: number;
  txnCount: number;
};

function categoryRole(
  category: string,
  amount: number,
): HistoricCategoryBucket["role"] {
  if (TRANSFER_LIKE.has(category)) return "transfer";
  if (category === "Salary" || category === "Income other") {
    return amount >= 0 ? "income" : "spend";
  }
  return amount >= 0 ? "income" : "spend";
}

/**
 * Group cashflow-relevant bank transactions into historic months.
 * Uses Monzo card/Flex dedupe by default. Categories re-resolved if missing.
 */
export function historicMonthlyCashflow(
  txns: BankTransaction[],
  opts?: { dedupeMonzo?: boolean },
): HistoricCashflowSummary {
  let source =
    opts?.dedupeMonzo === false ? txns : transactionsForCashflow(txns);
  source = source.map((t) =>
    t.category ? t : categoriseTransaction(t),
  );
  // Prefer stored category but refine blank
  source = source.map((t) => ({
    ...t,
    category: t.category ?? categoriseTransaction(t).category,
  }));

  const byMonth = new Map<string, BankTransaction[]>();
  for (const t of source) {
    const ym = t.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    const list = byMonth.get(ym) ?? [];
    list.push(t);
    byMonth.set(ym, list);
  }

  const months: HistoricMonthRow[] = [...byMonth.entries()]
    .sort((a, b) => b[0].localeCompare(a[0])) // newest first
    .map(([month, list]) => {
      const catMap = new Map<string, { amount: number; count: number }>();
      let income = 0;
      let spend = 0;
      let transferIn = 0;
      let transferOut = 0;

      for (const t of list) {
        const cat = t.category ?? "Other";
        const role = categoryRole(cat, t.amount);
        const prev = catMap.get(cat) ?? { amount: 0, count: 0 };
        prev.amount += t.amount;
        prev.count += 1;
        catMap.set(cat, prev);

        if (role === "transfer") {
          if (t.amount >= 0) transferIn += t.amount;
          else transferOut += Math.abs(t.amount);
        } else if (role === "income" && t.amount > 0) {
          income += t.amount;
        } else if (t.amount < 0) {
          spend += Math.abs(t.amount);
        } else if (t.amount > 0) {
          // other positive non-salary (refunds) count as income
          income += t.amount;
        }
      }

      const byCategory = [...catMap.entries()]
        .map(([category, v]) => ({
          category,
          amount: round2(v.amount),
          count: v.count,
          // Direction follows the category's net for the month, not the last txn seen.
          role: categoryRole(category, v.amount),
        }))
        .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

      return {
        month,
        income: round2(income),
        spend: round2(spend),
        net: round2(income - spend),
        transferIn: round2(transferIn),
        transferOut: round2(transferOut),
        txnCount: list.length,
        byCategory,
        transactionIds: list.map((t) => t.id),
        lastDate: list.reduce<string | undefined>(
          (max, t) => (max == null || t.date > max ? t.date : max),
          undefined,
        ),
      };
    });

  const monthCount = months.length;
  const totalIncome = round2(months.reduce((s, m) => s + m.income, 0));
  const totalSpend = round2(months.reduce((s, m) => s + m.spend, 0));
  const txnCount = months.reduce((s, m) => s + m.txnCount, 0);

  return {
    months,
    totalIncome,
    totalSpend,
    avgIncome: monthCount ? round2(totalIncome / monthCount) : 0,
    avgSpend: monthCount ? round2(totalSpend / monthCount) : 0,
    avgNet: monthCount
      ? round2((totalIncome - totalSpend) / monthCount)
      : 0,
    monthCount,
    txnCount,
  };
}

/** Transactions for a historic month, newest first. */
export function transactionsInMonth(
  txns: BankTransaction[],
  month: string,
  opts?: { dedupeMonzo?: boolean },
): BankTransaction[] {
  let source =
    opts?.dedupeMonzo === false ? txns : transactionsForCashflow(txns);
  return source
    .filter((t) => t.date.startsWith(month))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export type HistoricDayNotable = {
  id: string;
  description: string;
  amount: number;
};

export type HistoricDayRow = {
  date: string; // YYYY-MM-DD
  income: number;
  spend: number;
  net: number;
  txnCount: number;
  notable: HistoricDayNotable[];
};

/**
 * Day buckets for one historic month. Caller should pass an already
 * cashflow-deduped slice (set dedupeMonzo: false) so this stays O(month).
 */
export function historicDailyCashflow(
  txns: BankTransaction[],
  month: string,
  opts?: { dedupeMonzo?: boolean; notableLimit?: number },
): HistoricDayRow[] {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const source = (
    opts?.dedupeMonzo === false ? txns : transactionsForCashflow(txns)
  ).filter((t) => t.date.startsWith(month));
  const notableLimit = opts?.notableLimit ?? 2;
  const byDay = new Map<
    string,
    { income: number; spend: number; txnCount: number; notables: HistoricDayNotable[] }
  >();

  for (const t of source) {
    const date = t.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    let row = byDay.get(date);
    if (!row) {
      row = { income: 0, spend: 0, txnCount: 0, notables: [] };
      byDay.set(date, row);
    }
    row.txnCount += 1;
    // Day cells follow the day sheet: every statement line, including
    // transfer-like credits/debits. Month operating net still excludes them.
    if (t.amount > 0) {
      row.income += t.amount;
    } else if (t.amount < 0) {
      row.spend += Math.abs(t.amount);
    }
    row.notables.push({
      id: t.id,
      description: t.description,
      amount: t.amount,
    });
  }

  return [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, row]) => {
      row.notables.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
      return {
        date,
        income: round2(row.income),
        spend: round2(row.spend),
        net: round2(row.income - row.spend),
        txnCount: row.txnCount,
        notable: row.notables.slice(0, notableLimit),
      };
    });
}
