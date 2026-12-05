/**
 * P6-lite banking — manual accounts + CSV statement import.
 * Open Banking (regulated TPP) is a future adapter behind the same types.
 * Pure compute only.
 */

import { gbp, round2 } from "./money";
import type { NetWorthLine, PersonId } from "./types";

export type BankAccountType =
  | "current"
  | "savings"
  | "credit_card"
  /** Monzo Flex / similar BNPL ledger (not cash buffer) */
  | "bnpl"
  | "other";

/** Which Monzo pot a row came from (when detectable). */
export type BankTxnPot = "current" | "flex" | "unknown";

export interface BankAccount {
  id: string;
  label: string;
  institution?: string;
  type: BankAccountType;
  person: PersonId;
  /** Signed balance: positive = asset; credit cards often negative or separate liability */
  balance: number;
  /** If true, balance counts toward cash buffer for cashflow NW */
  includeInCashBuffer: boolean;
  /** Credit cards can also push min payment into cashflow later */
  aprPct?: number;
  asOf: string;
  notes?: string;
  /** Future: open banking account id */
  externalId?: string;
  source: "manual" | "csv" | "open_banking";
}

export interface BankTransaction {
  id: string;
  accountId: string;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** Original statement text when `description` was cleaned for display */
  rawDescription?: string;
  /** Signed: +in, -out */
  amount: number;
  balanceAfter?: number;
  category?: string;
  sourceFile?: string;
  /** Monzo Transaction ID (tx_…) when present — stable across exports */
  externalId?: string;
  /** Monzo Type column: Card payment, Flex, Faster payment, … */
  monzoType?: string;
  /** Notes / tags (e.g. "Paid for by Flex", "1 of 3 instalments…") */
  notes?: string;
  /** Detected pot: Flex vs current-account style */
  pot?: BankTxnPot;
}

export interface BankingBook {
  accounts: BankAccount[];
  transactions: BankTransaction[];
}

export function emptyBankingBook(): BankingBook {
  return { accounts: [], transactions: [] };
}

export function newBankAccountId(): string {
  return `ba_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Asset-side cash (current + savings with includeInCashBuffer, balance > 0). */
export function totalCashBuffer(accounts: BankAccount[]): number {
  return round2(
    accounts
      .filter(
        (a) =>
          a.includeInCashBuffer &&
          a.type !== "credit_card" &&
          a.type !== "bnpl",
      )
      .reduce((s, a) => s + Math.max(0, a.balance), 0),
  );
}

/** Sum of savings-account balances (latest known per account). */
export function totalSavingsBalance(accounts: BankAccount[]): number {
  return round2(
    accounts
      .filter((a) => a.type === "savings")
      .reduce((s, a) => s + Math.max(0, a.balance), 0),
  );
}

function isCashBufferAccount(a: BankAccount): boolean {
  return (
    a.includeInCashBuffer &&
    a.type !== "credit_card" &&
    a.type !== "bnpl"
  );
}

function isoDay(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  return value.slice(0, 10);
}

/** Latest statement/update day among cash-buffer accounts. */
export function cashBufferAsOf(accounts: BankAccount[]): string | null {
  let latest: string | null = null;
  for (const a of accounts) {
    if (!isCashBufferAccount(a)) continue;
    const d = isoDay(a.asOf);
    if (d && (latest == null || d > latest)) latest = d;
  }
  return latest;
}

export type LiquidSavingsObservation = {
  baseline: number | null;
  asOf: string | null;
};

/**
 * One liquid-cash figure for the calendar — never the book amount plus
 * account balances. A typed cash figure (including one dated today) wins
 * over imported account snapshots; accounts are only used when no typed
 * figure exists.
 */
export function resolveLiquidSavings(
  cashBalance: number,
  accounts: BankAccount[],
  cashBalanceAsOf?: string | null,
): LiquidSavingsObservation {
  if (cashBalance > 0) {
    return {
      baseline: round2(cashBalance),
      asOf: isoDay(cashBalanceAsOf),
    };
  }
  const hasBuffer = accounts.some(isCashBufferAccount);
  if (!hasBuffer) return { baseline: null, asOf: null };
  return { baseline: totalCashBuffer(accounts), asOf: cashBufferAsOf(accounts) };
}

/**
 * The cash book as runway and alerts read it: its cash figure is the typed
 * balance or, when none is typed, the bank cash buffer — never both. The
 * saved book is left alone.
 */
export function withLiquidCash<B extends { cashBalance: number; cashBalanceAsOf?: string }>(
  book: B,
  accounts: BankAccount[],
): B {
  if (book.cashBalance > 0) return book;
  const s = resolveLiquidSavings(book.cashBalance, accounts, book.cashBalanceAsOf);
  if (s.baseline == null || s.baseline <= 0) return book;
  return { ...book, cashBalance: s.baseline, cashBalanceAsOf: s.asOf ?? undefined };
}

/**
 * Latest known liquid cash + savings, or null when there is no figure.
 * Picks the book balance or the banking cash buffer — never both.
 */
export function liquidSavingsBaseline(
  cashBalance: number,
  accounts: BankAccount[],
  cashBalanceAsOf?: string | null,
): number | null {
  return resolveLiquidSavings(cashBalance, accounts, cashBalanceAsOf).baseline;
}

/**
 * Date the liquid savings baseline was observed. Null on a typed figure
 * means today — that is the day the household last set the balance.
 */
export function liquidSavingsAsOf(
  cashBalance: number,
  accounts: BankAccount[],
  cashBalanceAsOf?: string | null,
): string | null {
  return resolveLiquidSavings(cashBalance, accounts, cashBalanceAsOf).asOf;
}

/**
 * Card debt: treat absolute balance as amount owed
 * (UK statements often show positive outstanding).
 */
export function cardDebtAmount(a: BankAccount): number {
  if (a.type !== "credit_card" && a.type !== "bnpl") return 0;
  return round2(Math.abs(a.balance));
}

export function totalCardDebt(accounts: BankAccount[]): number {
  return round2(
    accounts
      .filter((a) => a.type === "credit_card" || a.type === "bnpl")
      .reduce((s, a) => s + cardDebtAmount(a), 0),
  );
}

/** Latest non-zero balanceAfter from imported txns for an account (if CSV had it). */
export function latestBalanceFromTransactions(
  txns: BankTransaction[],
  accountId: string,
): { balance: number; asOf: string } | null {
  const rows = txns
    .filter(
      (t) =>
        t.accountId === accountId &&
        t.balanceAfter != null &&
        Number.isFinite(t.balanceAfter),
    )
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return null;
  return { balance: rows[0].balanceAfter as number, asOf: rows[0].date };
}

export function bankAccountsToNetWorthLines(
  accounts: BankAccount[],
  asOf: string,
): NetWorthLine[] {
  const lines: NetWorthLine[] = [];
  for (const a of accounts) {
    if (a.type === "credit_card" || a.type === "bnpl") {
      const debt = cardDebtAmount(a);
      if (debt <= 0) continue;
      lines.push({
        id: `bank-card-${a.id}`,
        moduleId: "liabilities",
        label: a.label,
        person: a.person,
        assetValue: gbp(0),
        liabilityValue: gbp(debt),
        liquidity: "daily",
        asOf,
        confidence: "high",
      });
    } else {
      const asset = Math.max(0, a.balance);
      if (asset <= 0 && a.balance >= 0) continue;
      if (a.balance < 0) {
        // overdrawn current → liability
        lines.push({
          id: `bank-od-${a.id}`,
          moduleId: "liabilities",
          label: `${a.label} (overdrawn)`,
          person: a.person,
          assetValue: gbp(0),
          liabilityValue: gbp(-a.balance),
          liquidity: "daily",
          asOf,
          confidence: "high",
        });
      } else if (asset > 0) {
        lines.push({
          id: `bank-${a.id}`,
          moduleId: "cashflow",
          label: a.label,
          person: a.person,
          assetValue: gbp(asset),
          liabilityValue: gbp(0),
          liquidity: a.type === "savings" ? "weekly" : "daily",
          asOf,
          confidence: "high",
        });
      }
    }
  }
  return lines;
}

/** Monthly spend totals from transactions (outflows only) by YYYY-MM. */
export function monthlyOutflows(
  txns: BankTransaction[],
): Array<{ month: string; amount: number }> {
  const map = new Map<string, number>();
  for (const t of txns) {
    if (t.amount >= 0) continue;
    const month = t.date.slice(0, 7);
    map.set(month, (map.get(month) ?? 0) + Math.abs(t.amount));
  }
  return [...map.entries()]
    .map(([month, amount]) => ({ month, amount: round2(amount) }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export * from "./bankCsv";
export * from "./bankFlex";
export * from "./bankDedupe";
export { buildDemoBankingBook } from "./demoBanking";
