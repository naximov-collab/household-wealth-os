/**
 * M12 Big Purchase Simulator — compare cash / finance / delay / skip.
 */

import {
  runSpendScenario,
  type CashflowBook,
  type ScenarioInput,
  type ScenarioResult,
} from "./cashflow";

export type PurchaseFundingOption = "cash" | "loan" | "delay" | "skip";

export interface BigPurchaseInput {
  label: string;
  amount: number;
  whenMonth: string;
  /** Delay months if comparing delay option */
  delayMonths?: number;
  /** Loan APR % */
  loanAprPct?: number;
  loanTermMonths?: number;
  /** Card-style short finance optional */
  cardAprPct?: number;
  cardTermMonths?: number;
}

export interface BigPurchaseComparison {
  label: string;
  amount: number;
  options: Array<{
    id: PurchaseFundingOption;
    title: string;
    result: ScenarioResult | null;
  }>;
  /** Best option by remaining runway then interest */
  recommendedId: PurchaseFundingOption | null;
}

export const PURCHASE_PRESETS: Array<{
  id: string;
  label: string;
  amount: number;
}> = [
  { id: "car", label: "Car", amount: 12_000 },
  { id: "holiday", label: "Holiday", amount: 3_500 },
  { id: "home", label: "Home improvement", amount: 8_000 },
  { id: "wedding", label: "Wedding / event", amount: 15_000 },
  { id: "deposit", label: "Deposit top-up", amount: 20_000 },
  { id: "boiler", label: "Boiler / repair", amount: 2_500 },
];

export function compareBigPurchase(
  book: CashflowBook,
  input: BigPurchaseInput,
  horizonMonths = 24,
): BigPurchaseComparison {
  const base: Omit<ScenarioInput, "funding"> = {
    label: input.label,
    amount: input.amount,
    whenMonth: input.whenMonth,
    delayMonths: input.delayMonths ?? 6,
    aprPct: input.loanAprPct ?? 7.9,
    termMonths: input.loanTermMonths ?? 36,
  };

  const cash = runSpendScenario(
    book,
    { ...base, funding: "cash" },
    horizonMonths,
  );
  const loan = runSpendScenario(
    book,
    {
      ...base,
      funding: "loan",
      aprPct: input.loanAprPct ?? 7.9,
      termMonths: input.loanTermMonths ?? 36,
    },
    horizonMonths,
  );
  const delay = runSpendScenario(
    book,
    {
      ...base,
      funding: "delay",
      delayMonths: input.delayMonths ?? 6,
    },
    horizonMonths,
  );
  const skip = runSpendScenario(
    book,
    { ...base, amount: 0, funding: "cash", label: "Don't buy" },
    horizonMonths,
  );
  // Force skip narrative
  skip.narrative = `No purchase. Runway stays ~${skip.runwayMonthsBefore.toFixed(1)} months; emergency target ${skip.emergencyOkBefore ? "OK" : "short"}.`;
  skip.label = "Don't buy";
  skip.funding = "cash";

  const options: BigPurchaseComparison["options"] = [
    { id: "cash", title: "Pay cash now", result: cash },
    { id: "loan", title: "Finance (loan)", result: loan },
    { id: "delay", title: `Delay ${input.delayMonths ?? 6} months`, result: delay },
    { id: "skip", title: "Don't buy", result: skip },
  ];

  // Prefer options that keep emergency fund; then highest runway; then lowest interest
  const scored = options
    .filter((o) => o.result && o.id !== "skip")
    .map((o) => {
      const r = o.result!;
      return {
        id: o.id,
        score:
          (r.emergencyOkAfter ? 1000 : 0) +
          r.runwayMonthsAfter * 10 -
          r.totalInterest / 1000,
      };
    })
    .sort((a, b) => b.score - a.score);

  return {
    label: input.label,
    amount: input.amount,
    options,
    recommendedId: scored[0]?.id ?? "skip",
  };
}
