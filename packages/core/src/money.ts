import type { Money } from "./types";

export function gbp(amount: number): Money {
  return { amount, currency: "GBP" };
}

export function zeroGbp(): Money {
  return gbp(0);
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
  return { amount: a.amount + b.amount, currency: a.currency };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
