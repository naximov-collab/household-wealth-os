import { gbp, round2 } from "./money";
import type {
  AllocationSlice,
  ModuleId,
  NetWorthLine,
  NetWorthSnapshot,
} from "./types";

const MODULE_LABELS: Record<ModuleId, string> = {
  markets: "Public markets",
  "equity-comp": "Employer ShareSave",
  private: "Private Holdings",
  crypto: "Crypto",
  property: "Property",
  liabilities: "Debts",
  cashflow: "Cash",
  tax: "Tax",
  retirement: "Retirement",
  stress: "Stress",
  "big-purchase": "Big purchase",
  other: "Other",
};

export function sumNetWorth(lines: NetWorthLine[], asOf: string): NetWorthSnapshot {
  let assets = 0;
  let liabilities = 0;
  for (const line of lines) {
    assets += line.assetValue.amount;
    liabilities += line.liabilityValue.amount;
  }
  assets = round2(assets);
  liabilities = round2(liabilities);
  return {
    asOf,
    lines,
    totalAssets: gbp(assets),
    totalLiabilities: gbp(liabilities),
    netWorth: gbp(round2(assets - liabilities)),
  };
}

/** Asset allocation by module (liabilities excluded from weights). */
export function allocationByModule(lines: NetWorthLine[]): AllocationSlice[] {
  const totals = new Map<ModuleId, number>();
  for (const line of lines) {
    const v = line.assetValue.amount;
    if (v <= 0) continue;
    totals.set(line.moduleId, (totals.get(line.moduleId) ?? 0) + v);
  }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  if (sum <= 0) return [];
  return [...totals.entries()]
    .map(([moduleId, amount]) => ({
      moduleId,
      label: MODULE_LABELS[moduleId] ?? moduleId,
      amount: round2(amount),
      weight: amount / sum,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function moduleLabel(moduleId: ModuleId): string {
  return MODULE_LABELS[moduleId] ?? moduleId;
}
