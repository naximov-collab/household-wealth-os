/**
 * Value per owner and wrapper ("Alex ISA"), largest first, for the one-line
 * account split on the simpler Investments page. An unpriced line counts at
 * cost, as everywhere else.
 */

type SplitRow = { owner: string; account: string; marketValue: number | null; heldCost: number };

export function accountSplit(rows: SplitRow[]): Array<{ label: string; amount: number; weight: number }> {
  const by = new Map<string, number>();
  for (const r of rows) {
    const label = `${r.owner} ${r.account}`;
    by.set(label, (by.get(label) ?? 0) + (r.marketValue ?? r.heldCost));
  }
  const total = [...by.values()].reduce((s, v) => s + v, 0);
  return [...by]
    .map(([label, amount]) => ({ label, amount, weight: total > 0 ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

type CompanyRow = { stock: string; marketValue: number | null; heldCost: number };

/**
 * How concentrated the book is, by company: how many equal-sized holdings it
 * behaves like (1 / sum of squared weights) and the biggest company's share.
 * Rows should already be one per company (groupHoldingRowsByTicker).
 */
export function concentration(rows: CompanyRow[]): { effective: number; biggest: { name: string; weight: number } } | null {
  const values = rows.map((r) => ({ name: r.stock, value: Math.max(0, r.marketValue ?? r.heldCost) }));
  const total = values.reduce((s, v) => s + v.value, 0);
  if (!(total > 0)) return null;
  let sumSq = 0;
  let biggest = values[0]!;
  for (const v of values) {
    const w = v.value / total;
    sumSq += w * w;
    if (v.value > biggest.value) biggest = v;
  }
  return { effective: 1 / sumSq, biggest: { name: biggest.name, weight: biggest.value / total } };
}
