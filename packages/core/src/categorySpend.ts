/**
 * Category spend over time — pure helpers on historic month rows.
 * Used by Categories & transactions charts.
 */

import type { HistoricMonthRow } from "./historicCashflow";
import { round2 } from "./money";

export type CategorySpendOverTime = {
  /** Ascending YYYY-MM */
  months: string[];
  /** Category names, largest total spend first */
  categories: string[];
  /** Absolute spend [categoryIndex][monthIndex] */
  values: number[][];
  /** Total spend per month (same order as months) */
  monthlyTotal: number[];
  /** Total spend per category across the window */
  categoryTotals: number[];
};

/** Absolute merchant spend for one category bucket in a month. */
export function categorySpendAmount(
  amount: number,
  role: "income" | "spend" | "transfer",
): number {
  if (role !== "spend") return 0;
  return amount < 0 ? round2(Math.abs(amount)) : 0;
}

/**
 * Build a month × category spend matrix for charts.
 * Only spend-role buckets count. `topN` keeps the largest categories;
 * `include` forces a category into the set even if it ranks lower.
 */
export function categorySpendOverTime(
  monthRows: readonly HistoricMonthRow[],
  opts?: { topN?: number; include?: string | null },
): CategorySpendOverTime {
  const topN = opts?.topN ?? 5;
  const include = opts?.include?.trim() || null;
  const months = monthRows
    .map((m) => m.month)
    .filter((ym) => /^\d{4}-\d{2}$/.test(ym))
    .slice()
    .sort((a, b) => a.localeCompare(b));

  if (months.length === 0) {
    return {
      months: [],
      categories: [],
      values: [],
      monthlyTotal: [],
      categoryTotals: [],
    };
  }

  const byMonth = new Map(monthRows.map((m) => [m.month, m]));
  const totals = new Map<string, number>();

  for (const ym of months) {
    const row = byMonth.get(ym);
    if (!row) continue;
    for (const b of row.byCategory) {
      const spend = categorySpendAmount(b.amount, b.role);
      if (spend <= 0) continue;
      totals.set(b.category, (totals.get(b.category) ?? 0) + spend);
    }
  }

  const ranked = [...totals.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const picked: string[] = [];
  for (const [name] of ranked) {
    if (picked.length >= topN) break;
    picked.push(name);
  }
  if (include && !picked.some((c) => c.toLowerCase() === include.toLowerCase())) {
    const hit = ranked.find(
      ([n]) => n.toLowerCase() === include.toLowerCase(),
    );
    // Keep the top spenders and append the focused category so a selection
    // always appears on the chart even when it is outside the top N.
    picked.push(hit?.[0] ?? include);
  }

  const values = picked.map((cat) =>
    months.map((ym) => {
      const row = byMonth.get(ym);
      if (!row) return 0;
      const bucket = row.byCategory.find((b) => b.category === cat);
      if (!bucket) return 0;
      return categorySpendAmount(bucket.amount, bucket.role);
    }),
  );

  const monthlyTotal = months.map((_, mi) =>
    round2(values.reduce((s, row) => s + row[mi], 0)),
  );
  const categoryTotals = picked.map(
    (cat) => round2(totals.get(cat) ?? 0),
  );

  return {
    months,
    categories: picked,
    values,
    monthlyTotal,
    categoryTotals,
  };
}

/** Prior-month delta for one category (absolute spend). Null if no prior month. */
export function categorySpendDelta(
  series: CategorySpendOverTime,
  category: string,
  month: string,
): { current: number; prior: number; delta: number } | null {
  const ci = series.categories.findIndex(
    (c) => c.toLowerCase() === category.trim().toLowerCase(),
  );
  const mi = series.months.indexOf(month);
  if (ci < 0 || mi < 0) return null;
  const current = series.values[ci][mi] ?? 0;
  if (mi === 0) return { current, prior: 0, delta: current };
  const prior = series.values[ci][mi - 1] ?? 0;
  return { current, prior, delta: round2(current - prior) };
}
