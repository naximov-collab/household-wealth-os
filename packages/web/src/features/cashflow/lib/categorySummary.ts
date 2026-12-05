/**
 * Category colours and the month split shown on Categories.
 * Amounts are copied from the historic buckets — this file never recomputes money.
 */

import type { HistoricCategoryBucket } from "@investment-tracker/core";

/** Saturated swatches. Known household categories keep a stable colour. */
const NAMED: Record<string, string> = {
  Groceries: "#E85D4C",
  Food: "#F59E0B",
  "Eating out": "#F97316",
  Restaurants: "#F97316",
  Transport: "#3B82F6",
  Housing: "#7C3AED",
  Rent: "#7C3AED",
  Mortgage: "#6D28D9",
  Bills: "#4F46E5",
  Utilities: "#0EA5E9",
  Insurance: "#0D9488",
  Subscriptions: "#DB2777",
  Lifestyle: "#EA580C",
  Shopping: "#C026D3",
  Travel: "#0891B2",
  Holidays: "#0891B2",
  Entertainment: "#9333EA",
  Health: "#16A34A",
  "Personal care": "#E11D48",
  General: "#78716C",
  Other: "#57534E",
  Tax: "#475569",
  Salary: "#059669",
  "Income other": "#10B981",
  Transfers: "#64748B",
  Investments: "#334155",
  Savings: "#1D4ED8",
  Finances: "#64748B",
  Finance: "#64748B",
};

const PALETTE = [
  "#E11D48",
  "#F97316",
  "#EAB308",
  "#65A30D",
  "#059669",
  "#0D9488",
  "#0284C7",
  "#2563EB",
  "#4F46E5",
  "#7C3AED",
  "#C026D3",
  "#DB2777",
  "#B45309",
  "#0F766E",
  "#BE123C",
  "#1D4ED8",
];

export type CategorySlice = {
  category: string;
  /** Signed category net for the month, unchanged from the ledger. */
  amount: number;
  count: number;
  role: HistoricCategoryBucket["role"];
  /** |amount| ÷ sum of |amount| in this role. 0 when the group has no money. */
  share: number;
  color: string;
};

export type CategorySummary = {
  /** Caller-supplied month spend. Not derived from the slices. */
  spendTotal: number;
  /** Caller-supplied month income. Not derived from the slices. */
  incomeTotal: number;
  spend: CategorySlice[];
  income: CategorySlice[];
  transfer: CategorySlice[];
};

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (Math.imul(h, 31) + name.charCodeAt(i)) >>> 0;
  }
  return h;
}

function baseColor(name: string): string {
  return NAMED[name] ?? PALETTE[hashName(name) % PALETTE.length]!;
}

/** Stable colour, shifted only when another category in this month already took it. */
export function colorsForCategories(names: string[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const name of names) {
    if (out.has(name)) continue;
    let color = baseColor(name);
    if (used.has(color)) {
      const start = hashName(name) % PALETTE.length;
      for (let step = 0; step < PALETTE.length; step++) {
        const next = PALETTE[(start + step) % PALETTE.length]!;
        if (!used.has(next)) {
          color = next;
          break;
        }
      }
    }
    used.add(color);
    out.set(name, color);
  }
  return out;
}

function toSlices(
  buckets: HistoricCategoryBucket[],
  colors: Map<string, string>,
): CategorySlice[] {
  const ordered = [...buckets].sort((a, b) => {
    const bySize = Math.abs(b.amount) - Math.abs(a.amount);
    if (bySize !== 0) return bySize;
    return a.category.localeCompare(b.category);
  });
  const total = ordered.reduce((sum, b) => sum + Math.abs(b.amount), 0);
  return ordered.map((b) => ({
    category: b.category,
    amount: b.amount,
    count: b.count,
    role: b.role,
    share: total > 0 ? Math.abs(b.amount) / total : 0,
    color: colors.get(b.category) ?? baseColor(b.category),
  }));
}

/**
 * Split a month’s category buckets into spend, income, and transfers.
 * `spendTotal` and `incomeTotal` are passed through so the hero figures
 * stay the month totals already computed for the calendar.
 */
export function summariseCategories(
  buckets: HistoricCategoryBucket[],
  spendTotal: number,
  incomeTotal: number,
): CategorySummary {
  const colors = colorsForCategories(buckets.map((b) => b.category));
  return {
    spendTotal,
    incomeTotal,
    spend: toSlices(
      buckets.filter((b) => b.role === "spend"),
      colors,
    ),
    income: toSlices(
      buckets.filter((b) => b.role === "income"),
      colors,
    ),
    transfer: toSlices(
      buckets.filter((b) => b.role === "transfer"),
      colors,
    ),
  };
}
