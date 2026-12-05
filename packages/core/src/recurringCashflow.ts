/**
 * High-confidence recurring income/spend from bank history → cashflow forecast.
 * Gate: same cleaned payee + tight amount, ≥3 hits. Dates only need to look
 * recurring (rough weekly / fortnightly / monthly spacing). Placement is a
 * typical-day window, not a calendar lock. Prefer miss over noise.
 */

import {
  isFlexFinancingMovement,
  transactionsForCashflow,
  type BankTransaction,
} from "./banking";
import {
  categoriseTransaction,
  type SpendCategory,
} from "./categoriseSpend";
import {
  type CashflowCadence,
  type CashflowItem,
  type CashflowKind,
} from "./cashflow";
import { merchantKey } from "./categoryBook";
import { round2 } from "./money";
import { cleanPaymentReference, stripFlexLeftToPay } from "./paymentReference";
import type { PersonId } from "./types";

const TRANSFER_LIKE = new Set([
  "Transfers",
  "Investments",
  "Savings",
  "Finances",
  "Finance",
  "Missing",
]);

/** Tag for auto-managed recurring series (subset of bank-auto family). */
export const RECURRING_NOTE = "bank-auto · recurring";

export type RecurringInterval = "weekly" | "fortnightly" | "monthly";

export type RecurringSeries = {
  seriesKey: string;
  label: string;
  /** Absolute amount per occurrence (before monthly conversion). */
  amount: number;
  /** Signed direction: +in / −out */
  direction: "in" | "out";
  interval: RecurringInterval;
  /** Typical calendar day 1–28 for placement — a window, not a lock. */
  typicalDay: number;
  category?: string;
  kind: CashflowKind;
  hitCount: number;
};

export type SyncRecurringOptions = {
  person?: PersonId;
  /** Horizon not used for storage — regular cadence projects indefinitely. */
  minHits?: number;
};

export function isBankRecurringItem(item: CashflowItem): boolean {
  return (item.notes ?? "").includes(RECURRING_NOTE);
}

export function recurringSeriesKeyFromNotes(notes: string | undefined): string | null {
  if (!notes) return null;
  const m = notes.match(/\bkey=([^\s]+)/);
  return m?.[1] ?? null;
}

function daysBetween(a: string, b: string): number {
  const t0 = Date.parse(`${a}T00:00:00Z`);
  const t1 = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return 0;
  return Math.round((t1 - t0) / 86_400_000);
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

function amountTolerance(medianAbs: number): number {
  // High-confidence only: exact or max(£2, ~2.5% of median).
  return Math.max(2, medianAbs * 0.025);
}

function amountsTight(absAmounts: number[]): boolean {
  if (absAmounts.length < 3) return false;
  const med = median(absAmounts);
  if (med <= 0) return false;
  const tol = amountTolerance(med);
  return absAmounts.every((a) => Math.abs(a - med) <= tol);
}

function medianAbsDev(nums: number[]): number {
  const med = median(nums);
  return median(nums.map((n) => Math.abs(n - med)));
}

/**
 * Infer cadence from count + typical spacing. Individual days / weekdays
 * are not a gate — only that gaps look roughly weekly, fortnightly, or monthly.
 * MAD keeps irregular shopping (wildly uneven gaps) out.
 */
function detectInterval(sortedDates: string[]): RecurringInterval | null {
  if (sortedDates.length < 3) return null;
  const gaps: number[] = [];
  for (let i = 1; i < sortedDates.length; i++) {
    const g = daysBetween(sortedDates[i - 1]!, sortedDates[i]!);
    if (g <= 0) return null;
    gaps.push(g);
  }

  const typical = median(gaps);
  const spread = medianAbsDev(gaps);

  if (typical >= 5 && typical <= 10 && spread <= 5) return "weekly";
  if (typical >= 11 && typical <= 20 && spread <= 6) return "fortnightly";
  if (typical >= 22 && typical <= 40 && spread <= 8) return "monthly";

  // One-per-month over consecutive months — day-of-month may wander.
  const months = [...new Set(sortedDates.map((d) => d.slice(0, 7)))].sort();
  if (months.length < 3) return null;
  const monthIdx = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    return y * 12 + m;
  };
  const mGaps = months.slice(1).map((ym, i) => monthIdx(ym) - monthIdx(months[i]!));
  if (mGaps.length >= 2 && mGaps.every((g) => g === 1)) return "monthly";
  if (
    mGaps.length >= 3 &&
    median(mGaps) === 1 &&
    mGaps.filter((g) => g === 1).length >= mGaps.length - 1 &&
    mGaps.every((g) => g >= 1 && g <= 2)
  ) {
    return "monthly";
  }
  return null;
}

/** Typical day in 1–28. Month-end wrap (28th + 1st) stays at month-end, not mid-month. */
function typicalPlacementDay(days: number[]): number {
  if (days.length === 0) return 1;
  const low = days.filter((d) => d <= 5).length;
  const high = days.filter((d) => d >= 25).length;
  if (low > 0 && high > 0 && low + high >= Math.ceil(days.length * 0.6)) {
    return 28;
  }
  return Math.min(28, Math.max(1, Math.round(median(days))));
}

/** Same-day / next-day retries only — never merge a month-end wrap (3–5 days). */
function collapseSameOccurrence(hits: BucketHit[]): BucketHit[] {
  const out: BucketHit[] = [];
  for (const h of hits) {
    const prev = out[out.length - 1];
    if (prev && daysBetween(prev.date, h.date) <= 1) {
      out[out.length - 1] = h;
      continue;
    }
    out.push(h);
  }
  return out;
}

function kindForSeries(
  category: string | undefined,
  direction: "in" | "out",
): CashflowKind {
  if (direction === "in") return "income";
  if (
    category === "Housing" ||
    category === "Utilities" ||
    category === "Insurance" ||
    category === "Tax"
  ) {
    return "bill";
  }
  return "discretionary";
}

function displayLabel(raw: string): string {
  const cleaned = stripFlexLeftToPay(cleanPaymentReference(raw)).trim();
  if (!cleaned) return "Recurring";
  return cleaned.replace(/\s+/g, " ").slice(0, 64);
}

function stableRecurringId(seriesKey: string): string {
  let h = 2166136261;
  for (let i = 0; i < seriesKey.length; i++) {
    h ^= seriesKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `cf_rec_${(h >>> 0).toString(36)}`;
}

function ordinalDay(day: number): string {
  const d = Math.min(28, Math.max(1, day));
  const suffix =
    d % 10 === 1 && d !== 11
      ? "st"
      : d % 10 === 2 && d !== 12
        ? "nd"
        : d % 10 === 3 && d !== 13
          ? "rd"
          : "th";
  return `${d}${suffix}`;
}

type BucketHit = {
  id: string;
  date: string;
  absAmount: number;
  description: string;
  category?: string;
};

const INTERVAL_DAYS: Record<RecurringInterval, number> = {
  weekly: 7,
  fortnightly: 14,
  monthly: 30,
};

/**
 * A series that has missed roughly two of its own cycles by the newest
 * statement row has stopped (cancelled gym, finished loan) — do not keep
 * forecasting it. Two and a half cycles leaves room for a late bill.
 */
function seriesIsStale(
  lastHit: string,
  interval: RecurringInterval,
  newestRow: string,
): boolean {
  return daysBetween(lastHit, newestRow) > INTERVAL_DAYS[interval] * 2.5;
}

/**
 * Bills change price. When the whole run is not one tight amount, the most
 * recent run that is (still ≥ minHits) carries the forecast — a £10.99 →
 * £12.99 subscription forecasts £12.99 rather than being dropped.
 */
function recentTightRun(series: BucketHit[], minHits: number): BucketHit[] | null {
  if (amountsTight(series.map((h) => h.absAmount))) return series;
  for (let start = 1; series.length - start >= minHits; start++) {
    const run = series.slice(start);
    if (amountsTight(run.map((h) => h.absAmount))) return run;
  }
  return null;
}

function detectRecurringBuckets(
  txns: BankTransaction[],
  minHits: number,
): { series: RecurringSeries[]; matchedIds: Set<string> } {
  let source = transactionsForCashflow(txns).map((t) =>
    t.category ? t : categoriseTransaction(t),
  );
  source = source.map((t) => ({
    ...t,
    category: t.category ?? categoriseTransaction(t).category,
  }));

  const buckets = new Map<string, BucketHit[]>();
  let newestRow = "";

  for (const t of source) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) continue;
    if (t.date > newestRow) newestRow = t.date;
    if (t.amount === 0) continue;
    if (isFlexFinancingMovement(t)) continue;
    const cat = t.category ?? "Other";
    if (TRANSFER_LIKE.has(cat)) continue;

    const direction: "in" | "out" = t.amount > 0 ? "in" : "out";
    // Income: only salary-like inflows (avoid refund noise).
    if (direction === "in" && cat !== "Salary" && cat !== "Income other") {
      continue;
    }

    // A Flex-funded bill reads "Gym · £60.80 left to pay" on the statement:
    // same series as the card line, so match on the merchant alone.
    const cleaned = stripFlexLeftToPay(cleanPaymentReference(t.description));
    const key = `${merchantKey(cleaned)}|${direction}`;
    if (!merchantKey(cleaned)) continue;

    const list = buckets.get(key) ?? [];
    list.push({
      id: t.id,
      date: t.date,
      absAmount: Math.abs(t.amount),
      description: cleaned,
      category: cat,
    });
    buckets.set(key, list);
  }

  const out: RecurringSeries[] = [];
  const matchedIds = new Set<string>();

  for (const [bucketKey, hits] of buckets) {
    if (hits.length < minHits) continue;

    hits.sort((a, b) => a.date.localeCompare(b.date));
    const occurrences = collapseSameOccurrence(hits);
    if (occurrences.length < minHits) continue;

    const series = recentTightRun(occurrences, minHits);
    if (!series) continue;

    const dates = series.map((h) => h.date);
    const interval = detectInterval(dates);
    if (!interval) continue;
    if (newestRow && seriesIsStale(dates[dates.length - 1]!, interval, newestRow)) {
      continue;
    }

    // Forecast the current price: the last three hits, not a multi-year median.
    const medAmt = round2(median(series.slice(-3).map((h) => h.absAmount)));
    const days = series.map((h) => Number(h.date.slice(8, 10)));
    const typicalDay = typicalPlacementDay(days);
    const labelHit = series[series.length - 1]!;
    const category = labelHit.category as SpendCategory | string | undefined;
    const direction = bucketKey.endsWith("|in") ? "in" : "out";
    const seriesKey = `${bucketKey}|${interval}`;

    for (const h of hits) matchedIds.add(h.id);
    out.push({
      seriesKey,
      label: displayLabel(labelHit.description),
      amount: medAmt,
      direction,
      interval,
      typicalDay,
      category,
      kind: kindForSeries(category, direction),
      hitCount: series.length,
    });
  }

  out.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  return { series: out, matchedIds };
}

/**
 * Detect high-confidence recurring series from historic bank lines.
 * Buckets by cleaned merchant + direction — O(n) group, O(k log k) per bucket.
 */
export function detectRecurringCashflow(
  txns: BankTransaction[],
  opts?: { minHits?: number },
): RecurringSeries[] {
  return detectRecurringBuckets(txns, opts?.minHits ?? 3).series;
}

/**
 * Statement lines that are not part of a live recurring series. Category
 * averages built from these do not count a salary or subscription twice
 * when that series is already its own forecast line.
 */
export function withoutRecurringTransactions(
  txns: BankTransaction[],
  opts?: { minHits?: number },
): BankTransaction[] {
  const { matchedIds } = detectRecurringBuckets(txns, opts?.minHits ?? 3);
  if (matchedIds.size === 0) return txns;
  return txns.filter((t) => !matchedIds.has(t.id));
}

function cadenceAndAmount(series: RecurringSeries): {
  cadence: CashflowCadence;
  amount: number;
} {
  if (series.interval === "weekly") {
    return { cadence: "weekly", amount: series.amount };
  }
  if (series.interval === "fortnightly") {
    // No native fortnightly cadence — store monthly equivalent.
    return { cadence: "monthly", amount: round2((series.amount * 26) / 12) };
  }
  return { cadence: "monthly", amount: series.amount };
}

export function recurringSeriesToItem(
  series: RecurringSeries,
  person: PersonId = "joint",
): CashflowItem {
  const { cadence, amount } = cadenceAndAmount(series);
  return {
    id: stableRecurringId(series.seriesKey),
    label: series.label,
    kind: series.kind,
    amount,
    cadence,
    person,
    category: series.category,
    notes: `${RECURRING_NOTE} · key=${series.seriesKey} · around the ${ordinalDay(series.typicalDay)} · ${series.hitCount} hits`,
  };
}

function recurringFingerprint(items: CashflowItem[]): string {
  return items
    .filter(isBankRecurringItem)
    .map((i) => `${i.id}|${i.amount}|${i.cadence}|${i.label}|${i.notes ?? ""}`)
    .sort()
    .join("\n");
}

/**
 * Replace auto recurring series from bank history. Idempotent: unchanged
 * fingerprint → changed=false. Preserves manual + non-recurring bank-auto lines.
 */
export function syncRecurringCashflowFromBank(
  txns: BankTransaction[],
  existing: CashflowItem[],
  opts?: SyncRecurringOptions,
): { items: CashflowItem[]; changed: boolean; added: number; removed: number } {
  const person = opts?.person ?? "joint";
  const detected = detectRecurringCashflow(txns, { minHits: opts?.minHits ?? 3 });
  const nextRecurring = detected.map((s) => recurringSeriesToItem(s, person));

  const keep = existing.filter((i) => !isBankRecurringItem(i));
  const removed = existing.length - keep.length;
  const items = [...keep, ...nextRecurring];
  const changed = recurringFingerprint(existing) !== recurringFingerprint(items);

  return {
    items,
    changed,
    added: nextRecurring.length,
    removed,
  };
}
