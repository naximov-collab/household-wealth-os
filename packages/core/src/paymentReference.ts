/**
 * Strip bank payment-reference noise from statement text.
 * NatWest-style lines are comma-separated merchant + FP stamp + hashes.
 * Monzo "Name" is usually already the merchant — leave it alone.
 */

const FP_STAMP =
  /^FP\s+\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{3,4})?$/i;
const P_DOT_REF = /^P\.\d{4,}$/i;
const LONG_ALNUM_ID = /^[A-Z0-9]{10,}$/i;
const BARE_DATE = /^\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{3,4})?$/;
const TRAILING_FP_BLOCK =
  /\s+FP\s+\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{3,4})?(?:\s+(?:P\.\d{4,}|[A-Z0-9]{10,}))*$/i;

export function isPaymentReferenceNoise(token: string): boolean {
  const t = token.trim();
  if (!t) return true;
  if (FP_STAMP.test(t) || P_DOT_REF.test(t) || BARE_DATE.test(t)) return true;
  if (LONG_ALNUM_ID.test(t) && /\d/.test(t)) return true;
  return false;
}

function firstHumanClause(raw: string): string | null {
  const clauses = raw
    .split(/\s*,\s*/)
    .map((c) => c.trim())
    .filter(Boolean);
  if (clauses.length <= 1) return null;

  const seen = new Set<string>();
  const human: string[] = [];
  let sawNoise = false;
  for (const clause of clauses) {
    const key = clause.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (isPaymentReferenceNoise(clause)) {
      sawNoise = true;
      continue;
    }
    human.push(clause);
  }

  if (!sawNoise) return null;
  return human[0] ?? null;
}

function stripTrailingRefBlock(text: string): string {
  const stripped = text.replace(TRAILING_FP_BLOCK, "").trim();
  return stripped.length >= 2 ? stripped : text;
}

/** Monzo Flex twin marker: "Merchant · £52.00 left to pay" (also "- £52 left to pay"). */
const FLEX_LEFT_TO_PAY =
  /\s*(?:[·•|]|[-–—]|\()?\s*£?\s*\d[\d,]*(?:\.\d{1,2})?\s+left\s+to\s+pay\)?\s*$/i;

/**
 * Drop the Flex "£N left to pay" tail so the merchant reads on its own.
 * Display and series-matching only — stored descriptions keep the marker,
 * which the Flex twin dedupe relies on.
 */
export function stripFlexLeftToPay(text: string): string {
  const stripped = text.replace(FLEX_LEFT_TO_PAY, "").trim();
  return stripped.length >= 2 ? stripped : text.trim();
}

/** First meaningful merchant / person; original text if unsure. */
export function cleanPaymentReference(raw: string): string {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return raw.trim();

  const fromClauses = firstHumanClause(text);
  if (fromClauses) return fromClauses;

  return stripTrailingRefBlock(text);
}

export function applyPaymentReferenceCleanup<
  T extends { description: string; rawDescription?: string },
>(txn: T): T {
  const source = txn.rawDescription ?? txn.description;
  const cleaned = cleanPaymentReference(source);
  if (cleaned === txn.description && (source === cleaned || txn.rawDescription === source)) {
    return txn;
  }
  return {
    ...txn,
    description: cleaned,
    rawDescription: source !== cleaned ? source : txn.rawDescription,
  };
}

export function migrateBankPaymentReferences<
  T extends { transactions: { description: string; rawDescription?: string }[] },
>(book: T): T {
  let changed = false;
  const transactions = book.transactions.map((t) => {
    const next = applyPaymentReferenceCleanup(t);
    if (next !== t) changed = true;
    return next;
  });
  return changed ? { ...book, transactions } : book;
}
