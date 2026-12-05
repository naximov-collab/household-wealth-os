import type { BankTransaction } from "./banking";
import {
  isFlexFinancingMovement,
  isFlexPurchase,
  isMonzoLeftToPayDescription,
} from "./bankFlex";
import { cleanPaymentReference } from "./paymentReference";

function normalizeMerchantKey(description: string): string {
  // Stable across dirty NatWest refs and cleaned display names
  const cleaned = cleanPaymentReference(description);
  const primary = cleaned.split("·")[0] ?? cleaned;
  return primary
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 48);
}

function daysBetweenIso(a: string, b: string): number {
  const da = Date.parse(a + "T00:00:00Z");
  const db = Date.parse(b + "T00:00:00Z");
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 9999;
  return Math.abs(db - da) / 86_400_000;
}

export type DedupeBankResult = {
  kept: BankTransaction[];
  /** Suppressed as cross-account / Flex twin of a kept row */
  suppressed: BankTransaction[];
  /** Dropped as Flex financing (instalments) — not spend */
  financing: BankTransaction[];
};

function isFlexish(t: BankTransaction): boolean {
  return isFlexPurchase(t) || t.pot === "flex";
}

/**
 * Whether two outflows are the same economic spend (keep one).
 *
 * Covers:
 * - Monzo short vs long name: "Waitrose & Partners" vs "Waitrose & Partners · WAITROSE…"
 * - Flex twin: "Amazon" vs "Amazon · £52 left to pay" / Paid for by Flex
 * - Same spend on two accounts (current + Flex export)
 */
function isSpendTwin(a: BankTransaction, b: BankTransaction): boolean {
  if (a.id === b.id) return false;
  if (a.amount >= 0 || b.amount >= 0) return false;
  if (Math.abs(Math.abs(a.amount) - Math.abs(b.amount)) > 0.02) return false;
  const ma = normalizeMerchantKey(a.description);
  const mb = normalizeMerchantKey(b.description);
  if (!ma || !mb || ma !== mb) return false;

  const days = daysBetweenIso(a.date, b.date);
  const aFlex = isFlexish(a);
  const bFlex = isFlexish(b);
  const leftDiff =
    isMonzoLeftToPayDescription(a.description) !==
    isMonzoLeftToPayDescription(b.description);

  // Same calendar day + same merchant + same amount → almost always Monzo dual format
  // (short name vs "Name · LOCATION" or re-import), not two separate shops.
  if (days === 0) return true;

  // Flex / left-to-pay twin within 14 days (may post a day later)
  if (days <= 14 && (aFlex !== bFlex || leftDiff)) return true;

  // Split across accounts (current + Flex ledgers) within 14 days
  if (days <= 14 && a.accountId !== b.accountId) return true;

  return false;
}

/** Prefer the row we keep when collapsing twins. */
function spendKeepRank(t: BankTransaction): number {
  let score = 0;
  if (!isFlexish(t)) score += 100;
  if (!isMonzoLeftToPayDescription(t.description)) score += 50;
  if (t.externalId) score += 20;
  if ((t.monzoType ?? "").toLowerCase() === "card payment") score += 10;
  // Prefer richer "Name · LOCATION" over bare merchant (but not left-to-pay)
  if (
    t.description.includes("·") &&
    !isMonzoLeftToPayDescription(t.description)
  ) {
    score += 5;
  }
  score += Math.min(t.description.length, 80) / 100;
  return score;
}

/** Merchant + pence; inflows / empty merchants never twin. */
function spendBucketParts(
  t: BankTransaction,
): { merchant: string; pence: number } | null {
  if (t.amount >= 0) return null;
  const merchant = normalizeMerchantKey(t.description);
  if (!merchant) return null;
  return { merchant, pence: Math.round(Math.abs(t.amount) * 100) };
}

/**
 * Deduplicate Monzo current + Flex ledgers for cashflow / spend analytics.
 *
 * Rules:
 * 1. Same Monzo externalId → keep one (first wins).
 * 2. Flex instalments / early repayments → financing (excluded from spend).
 * 3. Same-day same merchant+amount (short vs long Monzo description) → keep one.
 * 4. Card vs Flex twin ("Paid for by Flex" / "left to pay") within 14 days → keep non-Flex.
 * 5. Cross-account same merchant+amount within 14 days → keep one.
 */
export function dedupeBankTransactionsForCashflow(
  txns: BankTransaction[],
): DedupeBankResult {
  const financing: BankTransaction[] = [];
  const candidates: BankTransaction[] = [];
  for (const t of txns) {
    if (isFlexFinancingMovement(t)) financing.push(t);
    else candidates.push(t);
  }

  // externalId dedupe
  const byExt = new Map<string, BankTransaction>();
  const noExt: BankTransaction[] = [];
  for (const t of candidates) {
    if (t.externalId) {
      if (!byExt.has(t.externalId)) byExt.set(t.externalId, t);
    } else noExt.push(t);
  }
  let pool = [...byExt.values(), ...noExt];

  // Highest keep-rank first so the first twin we meet is the keeper
  const rankById = new Map<string, number>();
  for (const t of pool) rankById.set(t.id, spendKeepRank(t));
  pool = pool.slice().sort((a, b) => {
    const dr = (rankById.get(b.id) ?? 0) - (rankById.get(a.id) ?? 0);
    if (dr !== 0) return dr;
    return b.date.localeCompare(a.date);
  });

  // Same-merchant ±2p neighbourhood only — avoids O(n²) on multi-year ledgers.
  const buckets = new Map<string, BankTransaction[]>();
  for (const t of pool) {
    const parts = spendBucketParts(t);
    if (!parts) continue;
    const key = `${parts.merchant}|${parts.pence}`;
    const list = buckets.get(key);
    if (list) list.push(t);
    else buckets.set(key, [t]);
  }

  const kept: BankTransaction[] = [];
  const suppressed: BankTransaction[] = [];
  const used = new Set<string>();

  for (const t of pool) {
    if (used.has(t.id)) continue;

    const parts = spendBucketParts(t);
    if (parts) {
      for (let dp = -2; dp <= 2; dp++) {
        const neigh = buckets.get(`${parts.merchant}|${parts.pence + dp}`);
        if (!neigh) continue;
        for (const o of neigh) {
          if (used.has(o.id) || o.id === t.id) continue;
          if (!isSpendTwin(t, o)) continue;
          suppressed.push(o);
          used.add(o.id);
        }
      }
    }

    kept.push(t);
    used.add(t.id);
  }

  // Preserve original relative order (newest first) among kept
  kept.sort((a, b) => b.date.localeCompare(a.date));
  return { kept, suppressed, financing };
}

/** Transactions to feed category averages / push-to-cashflow. */
export function transactionsForCashflow(
  txns: BankTransaction[],
): BankTransaction[] {
  return dedupeBankTransactionsForCashflow(txns).kept;
}

/**
 * Identity key for a stored bank line (same account).
 * Used when Monzo externalId is missing (legacy imports / non-Monzo banks).
 */
export function bankTxnFingerprint(t: BankTransaction): string {
  return `${t.accountId}|${t.date}|${t.amount}|${normalizeMerchantKey(t.description)}`;
}

export type IncrementalBankMergeResult = {
  /** Full ledger after merge (newest first) */
  transactions: BankTransaction[];
  /** Brand-new rows appended */
  added: number;
  /** Incoming rows that matched an existing record (not re-inserted) */
  skippedDupes: number;
  /** Existing rows enriched (externalId / notes / category / balanceAfter / pot) */
  updated: number;
};

/**
 * Incremental statement merge: only insert rows not already stored.
 *
 * Match order for each incoming txn:
 * 1. Same `externalId` (Monzo tx_…) — anywhere in the book
 * 2. Same account + date + amount + normalized merchant
 * 3. Same account + date + amount + full description (legacy exact key)
 *
 * When a match is found, optionally fill missing fields on the stored row
 * (externalId, notes, monzoType, pot, category, balanceAfter) without
 * creating a second copy.
 */
export function mergeBankTransactionsIncremental(
  existing: BankTransaction[],
  incoming: BankTransaction[],
  opts?: { maxRows?: number },
): IncrementalBankMergeResult {
  const maxRows = opts?.maxRows ?? 12_000;
  if (incoming.length === 0) {
    return {
      transactions: existing,
      added: 0,
      skippedDupes: 0,
      updated: 0,
    };
  }

  const byExt = new Map<string, number>();
  const byFp = new Map<string, number>();
  const byExact = new Map<string, number>();
  /** account|date|amount → indices (soft match when unique) */
  const bySoft = new Map<string, number[]>();
  const next = existing.map((t) => ({ ...t }));

  const softKey = (t: BankTransaction) =>
    `${t.accountId}|${t.date}|${t.amount}`;

  const indexRow = (t: BankTransaction, i: number) => {
    if (t.externalId) byExt.set(t.externalId, i);
    byFp.set(bankTxnFingerprint(t), i);
    byExact.set(
      `${t.accountId}|${t.date}|${t.description}|${t.amount}`,
      i,
    );
    if (t.rawDescription && t.rawDescription !== t.description) {
      byExact.set(
        `${t.accountId}|${t.date}|${t.rawDescription}|${t.amount}`,
        i,
      );
    }
    const sk = softKey(t);
    const list = bySoft.get(sk) ?? [];
    if (!list.includes(i)) list.push(i);
    bySoft.set(sk, list);
  };
  next.forEach(indexRow);

  let added = 0;
  let skippedDupes = 0;
  let updated = 0;

  for (const raw of incoming) {
    let matchIdx = -1;
    if (raw.externalId && byExt.has(raw.externalId)) {
      matchIdx = byExt.get(raw.externalId)!;
    }
    if (matchIdx < 0) {
      const fp = bankTxnFingerprint(raw);
      if (byFp.has(fp)) matchIdx = byFp.get(fp)!;
    }
    if (matchIdx < 0) {
      const exact = `${raw.accountId}|${raw.date}|${raw.description}|${raw.amount}`;
      if (byExact.has(exact)) matchIdx = byExact.get(exact)!;
    }
    // Soft: same account + day + amount when only one candidate (desc may differ)
    if (matchIdx < 0) {
      const cands = bySoft.get(softKey(raw)) ?? [];
      if (cands.length === 1) {
        matchIdx = cands[0];
      } else if (cands.length > 1) {
        const mk = normalizeMerchantKey(raw.description);
        const hit = cands.find((i) => {
          const o = next[i];
          const ok = normalizeMerchantKey(o.description);
          return (
            ok === mk ||
            (ok.length >= 4 && mk.startsWith(ok)) ||
            (mk.length >= 4 && ok.startsWith(mk))
          );
        });
        if (hit != null) matchIdx = hit;
      }
    }

    if (matchIdx >= 0) {
      skippedDupes++;
      const cur = next[matchIdx];
      let changed = false;
      const patch: BankTransaction = { ...cur };
      if (!patch.externalId && raw.externalId) {
        patch.externalId = raw.externalId;
        changed = true;
      }
      if (!patch.notes && raw.notes) {
        patch.notes = raw.notes;
        changed = true;
      }
      if (!patch.monzoType && raw.monzoType) {
        patch.monzoType = raw.monzoType;
        changed = true;
      }
      if ((!patch.pot || patch.pot === "unknown") && raw.pot && raw.pot !== "unknown") {
        patch.pot = raw.pot;
        changed = true;
      }
      if (!patch.category && raw.category) {
        patch.category = raw.category;
        changed = true;
      }
      if (
        (patch.balanceAfter == null || !Number.isFinite(patch.balanceAfter)) &&
        raw.balanceAfter != null &&
        Number.isFinite(raw.balanceAfter)
      ) {
        patch.balanceAfter = raw.balanceAfter;
        changed = true;
      }
      if (raw.sourceFile && !patch.sourceFile) {
        patch.sourceFile = raw.sourceFile;
        changed = true;
      }
      if (!patch.rawDescription && raw.rawDescription) {
        patch.rawDescription = raw.rawDescription;
        changed = true;
      }
      {
        const existingSource = patch.rawDescription ?? patch.description;
        const incomingSource = raw.rawDescription ?? raw.description;
        const cleaned = cleanPaymentReference(existingSource);
        const incomingClean = cleanPaymentReference(incomingSource);
        if (
          cleaned === incomingClean &&
          (patch.description !== cleaned ||
            (existingSource !== cleaned && patch.rawDescription !== existingSource))
        ) {
          if (existingSource !== cleaned && !patch.rawDescription) {
            patch.rawDescription = existingSource;
          }
          patch.description = cleaned;
          changed = true;
        }
      }
      if (changed) {
        next[matchIdx] = patch;
        // Re-index externalId if newly set
        if (patch.externalId) byExt.set(patch.externalId, matchIdx);
        updated++;
      }
      continue;
    }

    // New row
    next.push({ ...raw });
    indexRow(raw, next.length - 1);
    added++;
  }

  next.sort((a, b) => b.date.localeCompare(a.date));
  return {
    transactions: next.slice(0, maxRows),
    added,
    skippedDupes,
    updated,
  };
}
