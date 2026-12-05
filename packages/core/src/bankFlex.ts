import type { BankTransaction, BankTxnPot } from "./banking";

// ── Monzo Flex / dual-pot helpers ─────────────────────────────────────────

/** Collapse case / extra spaces so “Paid  for by Flex” still matches. */
function normFlexText(s: string): string {
  return s.toLowerCase().replace(/[#_]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Notes + optional Tax/VAT column (household exports sometimes split them). */
export function joinFlexHaystack(...parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const t = (p ?? "").trim();
    if (!t) continue;
    // Skip pure money in a Tax column — wording is what we match.
    if (/^[£$€(\d.,\s)-]+$/.test(t)) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.join(" ");
}

function flexMatchHay(
  t: Partial<
    Pick<BankTransaction, "notes" | "description" | "category" | "monzoType">
  >,
): string {
  return normFlexText(
    joinFlexHaystack(t.notes, t.description, t.category, t.monzoType),
  );
}

/**
 * Spend charged straight to the Flex card. Keep the merchant + category.
 * Monzo: Notes and #tags = “Paid for by Flex”.
 */
const FLEX_CARD_SPEND_RE =
  /paid\s+for\s+by\s+flex|paid\s+by\s+flex|funded\s+by\s+flex/i;

/**
 * Flex / card paydown — not household spend.
 * Monzo wording varies: “Early payment towards”, “Earlier payment towards”,
 * “Extra payment towards”, “1 of 3 instalments towards …”.
 */
const FLEX_REPAYMENT_RE =
  /earlier\s+payments?\s+towards|early\s+payments?\s+towards|extra\s+payments?\s+towards|(?:\d+\s+of\s+\d+\s+)?instalments?\s+towards|flex\s+limit/i;

export function isFlexCardSpendNote(text: string | undefined): boolean {
  return FLEX_CARD_SPEND_RE.test(normFlexText(text ?? ""));
}

export function isFlexRepaymentNote(text: string | undefined): boolean {
  return FLEX_REPAYMENT_RE.test(normFlexText(text ?? ""));
}

/**
 * Monzo often appends "· £N left to pay" on the Flex twin of a card purchase
 * (same day, same amount, same merchant) — classic dual-ledger dupe.
 */
export function isMonzoLeftToPayDescription(description: string): boolean {
  return /left\s+to\s+pay/i.test(description);
}

export function detectMonzoPot(args: {
  monzoType?: string;
  notes?: string;
  description?: string;
  sourceFile?: string;
}): BankTxnPot {
  const type = (args.monzoType ?? "").toLowerCase();
  const hay = flexMatchHay(args);
  if (
    type === "flex" ||
    isFlexCardSpendNote(hay) ||
    isFlexRepaymentNote(hay) ||
    hay.includes("instalment") ||
    isMonzoLeftToPayDescription(args.description ?? "") ||
    (/flex/i.test(args.sourceFile ?? "") && type === "flex")
  ) {
    return "flex";
  }
  if (type === "card payment" || type.includes("faster payment") || type.includes("monzo")) {
    return "current";
  }
  return "unknown";
}

/** Flex instalments / early repayments — financing, not new merchant spend. */
export function isFlexFinancingMovement(
  t: Pick<BankTransaction, "notes" | "monzoType" | "amount"> &
    Partial<Pick<BankTransaction, "description" | "category">>,
): boolean {
  const hay = flexMatchHay(t);
  if (isFlexCardSpendNote(hay)) return false;
  if (isFlexRepaymentNote(hay)) return true;
  const type = (t.monzoType ?? "").toLowerCase();
  const cat = (t.category ?? "").toLowerCase();
  // Positive Flex ledger rows are almost always instalments / refunds of paydown
  if (type === "flex" && t.amount > 0) return true;
  if (
    type === "flex" &&
    (cat === "transfers" || cat === "tax" || cat === "loans & credit payments")
  ) {
    return true;
  }
  // Repayments have no merchant — Name blank, Description is just Flex.
  const desc = normFlexText(t.description ?? "");
  if (type === "flex" && (desc === "flex" || desc === "flex · flex")) {
    return true;
  }
  return false;
}

/**
 * Merchant spend funded by Flex:
 * - notes "Paid for by Flex" (classic export)
 * - description "… · £N left to pay" (same-account card→Flex move)
 * - pot/type Flex when already tagged — unless it is a repayment
 */
export function isFlexPurchase(
  t: Pick<BankTransaction, "notes" | "monzoType" | "amount"> &
    Partial<Pick<BankTransaction, "description" | "pot" | "category">>,
): boolean {
  if (t.amount >= 0) return false;
  if (isFlexFinancingMovement(t)) return false;
  const hay = flexMatchHay(t);
  if (isFlexCardSpendNote(hay)) return true;
  if (isMonzoLeftToPayDescription(t.description ?? "")) return true;
  if (t.pot === "flex" && (t.monzoType ?? "").toLowerCase() === "flex") {
    return true;
  }
  return false;
}
