/** M6 Liabilities domain — pure compute. */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

export type LiabilityKind =
  | "mortgage"
  | "credit_card"
  | "loan"
  /** Buy-now-pay-later (Monzo Flex, Klarna, Clearpay, etc.) */
  | "bnpl"
  | "other";

export interface LiabilityRecord {
  id: string;
  label: string;
  kind: LiabilityKind;
  person: PersonId;
  balance: number;
  /** APR as percent, e.g. 4.5 means 4.5% (0 for interest-free Flex if on track) */
  aprPct: number;
  minPayment?: number;
  termMonths?: number;
  linkedPropertyId?: string;
  notes?: string;
}

/** Short-term consumer debt (cards + BNPL) — higher liquidity in NW lines. */
export function isShortTermDebt(kind: LiabilityKind): boolean {
  return kind === "credit_card" || kind === "bnpl";
}

/** Human label for debt kind chips / selects. */
export function liabilityKindLabel(kind: LiabilityKind): string {
  switch (kind) {
    case "mortgage":
      return "Mortgage";
    case "credit_card":
      return "Credit card";
    case "loan":
      return "Loan";
    case "bnpl":
      return "BNPL · Monzo Flex";
    case "other":
      return "Other";
  }
}

/**
 * Suggested defaults when adding Monzo Flex (BNPL).
 * Flex is typically 3 equal monthly instalments at 0% if paid on schedule.
 */
export function monzoFlexDefaults(
  person: PersonId = "joint",
): Omit<LiabilityRecord, "id" | "balance"> & { balance: number } {
  return {
    label: "Monzo Flex",
    kind: "bnpl",
    person,
    balance: 0,
    aprPct: 0,
    minPayment: undefined,
    termMonths: 3,
    notes: "Monzo Flex · update balance & next instalment from the Monzo app",
  };
}

/**
 * Suggest equal instalment size for remaining BNPL months (0% model).
 * Returns null if not applicable.
 */
export function bnplSuggestedInstalment(l: Pick<
  LiabilityRecord,
  "balance" | "termMonths" | "kind" | "aprPct"
>): number | null {
  if (l.kind !== "bnpl" && l.kind !== "loan") return null;
  const months = l.termMonths ?? 0;
  if (months <= 0 || l.balance <= 0) return null;
  if (l.aprPct > 0 && l.kind !== "bnpl") return null;
  return round2(l.balance / months);
}

export function monthlyInterest(balance: number, aprPct: number): number {
  if (balance <= 0 || aprPct <= 0) return 0;
  return round2((balance * (aprPct / 100)) / 12);
}

/**
 * Rough months to clear if paying `payment` each month (interest-bearing simple model).
 * Returns null if payment ≤ interest or balance ≤ 0.
 */
export function monthsToPayoff(
  balance: number,
  aprPct: number,
  payment: number,
): number | null {
  if (balance <= 0) return 0;
  if (payment <= 0) return null;
  const r = aprPct / 100 / 12;
  if (r <= 0) {
    return Math.ceil(balance / payment);
  }
  if (payment <= balance * r) return null;
  const n = -Math.log(1 - (r * balance) / payment) / Math.log(1 + r);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.ceil(n);
}

export function liabilityToNetWorthLine(
  l: LiabilityRecord,
  asOf: string,
): NetWorthLine {
  return {
    id: `liability-${l.id}`,
    moduleId: "liabilities",
    label: l.label,
    person: l.person,
    assetValue: gbp(0),
    liabilityValue: gbp(Math.max(0, round2(l.balance))),
    liquidity: isShortTermDebt(l.kind) ? "daily" : "locked",
    asOf,
    confidence: "high",
  };
}

export function liabilitiesToNetWorthLines(
  liabilities: LiabilityRecord[],
  asOf: string,
): NetWorthLine[] {
  return liabilities
    .filter((l) => l.balance > 0)
    .map((l) => liabilityToNetWorthLine(l, asOf));
}

export function totalDebt(liabilities: LiabilityRecord[]): number {
  return round2(liabilities.reduce((s, l) => s + Math.max(0, l.balance), 0));
}

export function weightedApr(liabilities: LiabilityRecord[]): number | null {
  const withBal = liabilities.filter((l) => l.balance > 0);
  const sum = withBal.reduce((s, l) => s + l.balance, 0);
  if (sum <= 0) return null;
  return round2(
    withBal.reduce((s, l) => s + l.balance * l.aprPct, 0) / sum,
  );
}

export function newLiabilityId(): string {
  return `debt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
