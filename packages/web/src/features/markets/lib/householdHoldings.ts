/**
 * One row per company across the household, for the decision board. Lines join
 * when they share a ticker or the same imported name, so one company held
 * under two tickers (Alphabet as GOOG in one account, GOOGL in another) counts
 * once.
 */

import type { DecisionHolding } from "@investment-tracker/engine";

type HouseholdLine = {
  symbol: string | null;
  name: string;
  owner: string;
  account: string;
  valueGbp: number;
};

export function mergeHouseholdLines(lines: HouseholdLine[]): DecisionHolding[] {
  const rows: DecisionHolding[] = [];
  const bySymbol = new Map<string, DecisionHolding>();
  const byName = new Map<string, DecisionHolding>();
  for (const l of lines) {
    if (!(l.valueGbp > 0)) continue;
    const name = l.name.trim().toLowerCase();
    let row = (l.symbol ? bySymbol.get(l.symbol) : undefined) ?? byName.get(name);
    if (!row) {
      row = { symbol: l.symbol, name: l.name, valueGbp: 0, accounts: [] };
      rows.push(row);
    }
    if (!row.symbol && l.symbol) row.symbol = l.symbol;
    if (l.symbol && !bySymbol.has(l.symbol)) bySymbol.set(l.symbol, row);
    if (!byName.has(name)) byName.set(name, row);
    row.valueGbp += l.valueGbp;
    row.accounts.push({ owner: l.owner, account: l.account, valueGbp: l.valueGbp });
  }
  return rows;
}
