/**
 * Auto-categorise bank transactions → spend categories + cashflow kinds.
 * Keyword rules (UK-oriented). User can override category on a txn.
 */

import {
  isFlexFinancingMovement,
  isFlexPurchase,
  mapExternalCategory,
  transactionsForCashflow,
  type BankTransaction,
} from "./banking";
import type { CashflowItem, CashflowKind } from "./cashflow";
import { newCashflowItemId } from "./cashflow";
import { round2 } from "./money";
import type { PersonId } from "./types";

export type SpendCategory =
  | "Salary"
  | "Housing"
  | "Utilities"
  | "Groceries"
  | "Transport"
  | "Insurance"
  | "Health"
  | "Subscriptions"
  | "Eating out"
  | "Shopping"
  | "Travel"
  | "Entertainment"
  | "Transfers"
  | "Tax"
  | "Investments"
  | "Income other"
  | "Other";

export type CategoryRule = {
  /** Built-in or user custom category name */
  category: SpendCategory | string;
  /** Cashflow kind for outflows; income kinds for inflows */
  kindOut: CashflowKind;
  kindIn: CashflowKind;
  /** Lowercase substrings matched against description */
  keywords: string[];
};

/** First match wins. Household-specific merchants from Expenses analysis + UK brands. */
export const DEFAULT_CATEGORY_RULES: CategoryRule[] = [
  {
    category: "Transfers",
    kindOut: "discretionary",
    // Internal transfers must NOT become "income" for cashflow run-rate
    kindIn: "discretionary",
    keywords: [
      "monzo", "mondo", "payment received", "direct debit payment - thank you",
      "to a/c", "early payment towards", "earlier payment towards",
      "extra payment towards", "shawbrook", "b/card plat",
      "nwestplat", "nw mastercard", "lloyds bank", "standing order alex",
      "sam doe", "alex doe", "doe", "transfer", "faster payment",
      "chase", "bondsmith", "ns&i", "nsi ", "top up", "pot ", "savings",
      "personal savings", "flex limit", "instalment", "between accounts",
      "sent from monzo", "paid to monzo", "round up",
    ],
  },
  {
    category: "Salary",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: [
      "nwm plc payroll", "payroll", "salary", "contractor datacy", "datacy",
      "wages", " fps", "bacs", "employer",
    ],
  },
  {
    category: "Income other",
    kindOut: "income",
    kindIn: "income",
    keywords: [
      "ebay commerce", "post office counter", "interest",
      "dividend", "refund", "cashback", "hmrc repayment", "tax refund",
    ],
  },
  {
    category: "Housing",
    kindOut: "bill",
    kindIn: "income",
    keywords: [
      "santander mortgage", "bham midshires", "first port", "firstport",
      "aniosara", "glodeanu", "david chandler", "mortgage", "council tax", "tandridge",
    ],
  },
  {
    category: "Tax",
    kindOut: "bill",
    kindIn: "income",
    keywords: ["hmrc", "self assessment", "dvla"],
  },
  {
    category: "Utilities",
    kindOut: "bill",
    kindIn: "income",
    keywords: [
      "octopus energy", "virgin media", "biffa", "thames water", "british gas",
      "edf energy", "voxi", "smarty", "bt group", "sky digital", "vodafone",
      "giffgaff", "cloudflare", "amazon web services", "google workspace",
    ],
  },
  {
    category: "Insurance",
    kindOut: "bill",
    kindIn: "income",
    keywords: [
      "animal friends", "hastings insurance", "pet ins", "lifepoll", "aviva",
      "direct line", "aa membership", "insurance",
    ],
  },
  {
    category: "Groceries",
    kindOut: "bill",
    kindIn: "income",
    keywords: [
      "waitrose", "tesco", "sainsbury", "asda", "aldi", "lidl", "m&s food",
      "ocado", "iceland", "w wing yip", "morrisons",
    ],
  },
  {
    category: "Transport",
    kindOut: "bill",
    kindIn: "income",
    keywords: [
      "transport for london", "eurotunnel", "le shuttle", "trainline",
      "uber eats", "uber", "shell", "esso", "parking", "paybyphone",
      "q park", "gatwick airport", "tfl",
    ],
  },
  {
    category: "Health",
    kindOut: "bill",
    kindIn: "income",
    keywords: ["boots", "pharmacy", "dentist", "bupa", "specsavers", "croydon gym", "gym club"],
  },
  {
    category: "Subscriptions",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: [
      "netflix", "spotify", "disney", "amazon prime", "apple.com/bill", "icloud",
      "claude", "openai", "xai llc", "chatgpt",
    ],
  },
  {
    category: "Eating out",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: [
      "deliveroo", "just eat", "mcdonald", "nando", "domino", "greggs",
      "starbucks", "costa", "kok sur mer", "restaurant", "pizza",
    ],
  },
  {
    category: "Shopping",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: [
      "amazon", "ebay", "argos", "john lewis", "ikea", "screwfix", "toolstation",
      "b&q", "wickes", "etsy", "marks & spencer", "marks&spencer",
    ],
  },
  {
    category: "Travel",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: [
      "center parcs", "airbnb", "booking.com", "easyjet", "ryanair",
      "british airways", "hotel", "stella hotels",
    ],
  },
  {
    category: "Entertainment",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: ["cinema", "odeon", "ticketmaster", "steam", "playstation"],
  },
  {
    category: "Investments",
    kindOut: "discretionary",
    kindIn: "income",
    keywords: ["hargreaves", "vanguard", "trading 212", "freetrade", "aj bell"],
  },
];

/** Avoid false positives like “tfl” inside “netflix”. */
const keywordMatcherCache = new Map<string, (hay: string) => boolean>();

function matcherForKeyword(keyword: string): (hay: string) => boolean {
  const cached = keywordMatcherCache.get(keyword);
  if (cached) return cached;
  const kw = keyword.toLowerCase().trim();
  let fn: (hay: string) => boolean;
  if (!kw) {
    fn = () => false;
  } else if (/[\s.*]/.test(kw)) {
    const needle = kw.replace(/\*/g, "");
    fn = (hay) => hay.includes(needle);
  } else {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i");
    fn = (hay) => re.test(hay);
  }
  keywordMatcherCache.set(keyword, fn);
  return fn;
}

function matchesKeyword(haystack: string, keyword: string): boolean {
  return matcherForKeyword(keyword)(haystack.toLowerCase());
}

export function categoriseDescription(
  description: string,
  amount: number,
  rules: CategoryRule[] = DEFAULT_CATEGORY_RULES,
): {
  category: SpendCategory | string;
  kind: CashflowKind;
  matchedKeyword?: string;
} {
  const hay = description.toLowerCase();
  for (const rule of rules) {
    for (const kw of rule.keywords) {
      if (matchesKeyword(hay, kw)) {
        const kind = amount >= 0 ? rule.kindIn : rule.kindOut;
        // Income-ish categories force income on inflows
        if (amount >= 0 && rule.category === "Salary") {
          return { category: rule.category, kind: "income", matchedKeyword: kw };
        }
        return {
          category: rule.category,
          kind,
          matchedKeyword: kw,
        };
      }
    }
  }
  if (amount >= 0) {
    return { category: "Income other", kind: "income" };
  }
  return { category: "Other", kind: "discretionary" };
}

/**
 * Household / pot movements Monzo often tags as "Income" or "General".
 * These must not enter cashflow as salary-like income.
 */
export function looksLikeInternalTransfer(description: string): boolean {
  const d = description.toLowerCase();
  const patterns = [
    /\bdoe\b/,
    /\bchase\b/,
    /\bmonzo\b/,
    /\bmondo\b/,
    /\bbondsmith\b/,
    /\bns&i\b/,
    /\btop up\b/,
    /\bpot\b/,
    /\btransfer\b/,
    /\bbetween accounts\b/,
    /\bsavings\b/,
    /\bflex\b.*instalment/,
    /\binstalment\b/,
    /\bearlier\s+payments?\s+towards\b/,
    /\bearly\s+payments?\s+towards\b/,
    /\bextra\s+payments?\s+towards\b/,
    /\bpersonal\b/, // Monzo "Personal" pot
    /\bhome improvements\b/,
  ];
  return patterns.some((re) => re.test(d));
}

/** Drop a trailing “ · Flex” subtitle so keyword rules see the merchant. */
function merchantForCategorise(description: string): string {
  const stripped = description.replace(/\s*·\s*flex\s*$/i, "").trim();
  return stripped || description;
}

export function categoriseTransaction(
  txn: BankTransaction,
  rules?: CategoryRule[],
): BankTransaction {
  if (isFlexFinancingMovement(txn)) {
    return { ...txn, category: "Transfers" };
  }

  const fromDesc = categoriseDescription(
    merchantForCategorise(txn.description),
    txn.amount,
    rules,
  );

  if (isFlexPurchase(txn) && txn.category && txn.category.trim()) {
    const raw = txn.category.trim();
    const mapped = mapExternalCategory(raw) ?? raw;
    const rawL = raw.toLowerCase();
    if (rawL === "holidays" || rawL.includes("holiday")) {
      return { ...txn, category: "Travel" };
    }
    if (rawL === "general" || mapped === "Other") {
      if (
        fromDesc.category !== "Other" &&
        fromDesc.category !== "Income other" &&
        fromDesc.category !== "Transfers"
      ) {
        return { ...txn, category: fromDesc.category };
      }
      return { ...txn, category: "Other" };
    }
    if (mapped !== "Transfers") {
      return { ...txn, category: mapped };
    }
  }

  if (txn.category && txn.category.trim()) {
    const raw = txn.category.trim();
    const mapped = mapExternalCategory(raw) ?? raw;
    const rawL = raw.toLowerCase();

    // Monzo "Income" includes family P2P and pot top-ups — refine with description
    if (rawL === "income" || mapped === "Income other") {
      if (fromDesc.category === "Salary") {
        return { ...txn, category: "Salary" };
      }
      if (
        fromDesc.category === "Transfers" ||
        looksLikeInternalTransfer(txn.description)
      ) {
        return { ...txn, category: "Transfers" };
      }
      // Explicit income keywords (refund, interest, …)
      if (fromDesc.category === "Income other") {
        return { ...txn, category: "Income other" };
      }
      // Unrecognised credit labelled Income by Monzo → not run-rate salary
      return { ...txn, category: "Transfers" };
    }

    // Pot / finance movements
    if (
      rawL === "savings" ||
      rawL === "finances" ||
      rawL === "finance" ||
      mapped === "Savings"
    ) {
      return { ...txn, category: "Transfers" };
    }

    // Monzo "General" is a bucket — prefer keyword rules when specific
    if (rawL === "general" || mapped === "Other") {
      if (
        fromDesc.category !== "Other" &&
        fromDesc.category !== "Income other"
      ) {
        return { ...txn, category: fromDesc.category };
      }
      if (looksLikeInternalTransfer(txn.description)) {
        return { ...txn, category: "Transfers" };
      }
      return { ...txn, category: "Other" };
    }

    // Holidays → Travel for our taxonomy
    if (rawL === "holidays" || rawL.includes("holiday")) {
      return { ...txn, category: "Travel" };
    }

    return { ...txn, category: mapped };
  }

  if (looksLikeInternalTransfer(txn.description) && txn.amount > 0) {
    return { ...txn, category: "Transfers" };
  }
  return { ...txn, category: fromDesc.category };
}

/** Force re-run rules even if category already set. */
export function recategoriseTransaction(
  txn: BankTransaction,
  rules?: CategoryRule[],
): BankTransaction {
  if (isFlexFinancingMovement(txn)) {
    return { ...txn, category: "Transfers" };
  }
  if (isFlexPurchase(txn)) {
    const raw = (txn.category ?? "").trim();
    const mapped = raw ? (mapExternalCategory(raw) ?? raw) : "";
    const rawL = raw.toLowerCase();
    if (
      raw &&
      rawL !== "general" &&
      mapped !== "Other" &&
      mapped !== "Transfers"
    ) {
      if (rawL === "holidays" || rawL.includes("holiday")) {
        return { ...txn, category: "Travel" };
      }
      return { ...txn, category: mapped };
    }
    const fromDesc = categoriseDescription(
      merchantForCategorise(txn.description),
      txn.amount,
      rules,
    );
    // Bare “Flex” must not become a transfer — this is card spend.
    if (fromDesc.category === "Transfers") {
      return { ...txn, category: "Other" };
    }
    return { ...txn, category: fromDesc.category };
  }
  const { category } = categoriseDescription(txn.description, txn.amount, rules);
  return { ...txn, category };
}

export function categoriseAll(
  txns: BankTransaction[],
  opts?: { force?: boolean; rules?: CategoryRule[] },
): BankTransaction[] {
  return txns.map((t) =>
    opts?.force
      ? recategoriseTransaction(t, opts.rules)
      : categoriseTransaction(t, opts?.rules),
  );
}

export type CategorySpendRow = {
  category: string;
  kind: CashflowKind;
  /** Average monthly outflow (absolute) or inflow for income */
  monthlyAverage: number;
  txnCount: number;
  total: number;
};

/** Monzo export buckets still need keyword refinement. */
function needsCategoryRefine(t: BankTransaction): boolean {
  const raw = (t.category ?? "").trim();
  if (!raw) return true;
  const k = raw.toLowerCase();
  return (
    k === "income" ||
    k === "general" ||
    k === "savings" ||
    k === "finances" ||
    k === "finance" ||
    k === "holidays" ||
    k.includes("holiday")
  );
}

/**
 * Average monthly spend/income by category.
 * Uses a recent lookback window (default 12 months) so 10y Monzo history
 * does not dominate the run-rate. Outflows → positive monthlyAverage expense.
 * Only Salary / Income other count as income (not Transfers).
 */
export function averageMonthlyByCategory(
  txns: BankTransaction[],
  opts?: {
    onlyOutflows?: boolean;
    minMonths?: number;
    dedupeMonzo?: boolean;
    /** Only include txns on/after this many months before the latest txn (default 12) */
    lookbackMonths?: number;
  },
): CategorySpendRow[] {
  // Collapse Monzo card + Flex twins / instalments before averaging
  let source =
    opts?.dedupeMonzo === false ? txns : transactionsForCashflow(txns);
  if (source.length === 0) return [];

  // Re-resolve only missing / Monzo bucket labels (Income, General, …)
  source = source.map((t) =>
    needsCategoryRefine(t) ? categoriseTransaction(t) : t,
  );

  const dates = source.map((t) => t.date).sort();
  const last = dates[dates.length - 1];
  const lookback = opts?.lookbackMonths ?? 12;
  const cutoff = addMonthsYm(last.slice(0, 7), -(lookback - 1)) + "-01";
  source = source.filter((t) => t.date >= cutoff);
  if (source.length === 0) return [];

  const dates2 = source.map((t) => t.date).sort();
  const first = dates2[0];
  const last2 = dates2[dates2.length - 1];
  const months = monthsBetween(first, last2) || opts?.minMonths || 1;
  const span = Math.max(months, opts?.minMonths ?? 1);

  type Agg = { total: number; count: number; kind: CashflowKind };
  const map = new Map<string, Agg>();

  for (const t of source) {
    const cat =
      t.category ??
      categoriseDescription(t.description, t.amount).category;
    if (opts?.onlyOutflows && t.amount >= 0) continue;

    // Kind for aggregation: only true income categories, never Transfers
    let kind: CashflowKind = "discretionary";
    if (cat === "Salary" || cat === "Income other") {
      kind = t.amount >= 0 ? "income" : "discretionary";
    } else if (
      cat === "Housing" ||
      cat === "Utilities" ||
      cat === "Insurance" ||
      cat === "Tax"
    ) {
      kind = "bill";
    } else if (cat === "Transfers" || cat === "Investments") {
      kind = "discretionary"; // excluded later for cashflow suggest
    }

    const prev = map.get(cat) ?? {
      total: 0,
      count: 0,
      kind,
    };
    prev.total += t.amount;
    prev.count += 1;
    if (kind === "bill") prev.kind = "bill";
    if (kind === "income") prev.kind = "income";
    map.set(cat, prev);
  }

  const rows: CategorySpendRow[] = [];
  for (const [category, agg] of map) {
    // Income: only Salary / Income other with net inflows
    if (category === "Salary" || category === "Income other") {
      const inflow = Math.max(0, agg.total);
      if (inflow <= 0) continue;
      rows.push({
        category,
        kind: "income",
        monthlyAverage: round2(inflow / span),
        txnCount: agg.count,
        total: round2(inflow),
      });
      continue;
    }
    // Never treat Transfers / Investments as spend run-rate here
    if (category === "Transfers" || category === "Investments") continue;

    const spent = Math.abs(Math.min(0, agg.total));
    if (spent <= 0) continue;
    rows.push({
      category,
      kind: agg.kind === "bill" ? "bill" : "discretionary",
      monthlyAverage: round2(spent / span),
      txnCount: agg.count,
      total: round2(spent),
    });
  }
  return rows.sort((a, b) => b.monthlyAverage - a.monthlyAverage);
}

function addMonthsYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthsBetween(fromIso: string, toIso: string): number {
  const [y1, m1] = fromIso.slice(0, 7).split("-").map(Number);
  const [y2, m2] = toIso.slice(0, 7).split("-").map(Number);
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1);
}

type CashflowSuggestOptions = {
  person?: PersonId;
  /** Only replace items tagged as bank-auto */
  replaceAutoOnly?: boolean;
  /** Skip Transfers and Investments by default */
  skipCategories?: string[];
  minMonthly?: number;
  /** Months of bank history to average (default 12) */
  lookbackMonths?: number;
};

const AUTO_NOTE = "bank-auto";

/**
 * Build monthly cashflow items from categorised bank spend averages.
 * Tags notes with bank-auto so re-runs can replace them.
 *
 * Income: only Salary (+ Income other if still present after transfer filtering).
 * Spend: merchant categories; never Transfers / pot movements.
 * Window: last 12 months by default (not full multi-year Monzo history).
 */
export function suggestCashflowFromBank(
  txns: BankTransaction[],
  existing: CashflowItem[],
  opts?: CashflowSuggestOptions,
): { items: CashflowItem[]; replaced: number; added: number } {
  const skip = new Set(
    opts?.skipCategories ?? [
      "Transfers",
      "Investments",
      "Savings",
      "Finances",
      "Finance",
      "Missing",
    ],
  );
  const min = opts?.minMonthly ?? 5;
  const person = opts?.person ?? "joint";
  const lookbackMonths = opts?.lookbackMonths ?? 12;

  const rows = averageMonthlyByCategory(txns, {
    minMonths: 1,
    lookbackMonths,
  });
  const keep = existing.filter((i) => {
    if (opts?.replaceAutoOnly === false) return true;
    if (!i.notes?.includes(AUTO_NOTE)) return true;
    // Preserve high-confidence recurring series (managed separately).
    if (i.notes.includes("bank-auto · recurring")) return true;
    return false;
  });
  let replaced = existing.length - keep.length;
  let added = 0;
  const next = [...keep];

  for (const row of rows) {
    if (skip.has(row.category)) continue;
    if (row.monthlyAverage < min) continue;
    // Income: only salary-like
    if (row.kind === "income") {
      if (row.category !== "Salary" && row.category !== "Income other") continue;
    }

    const item: CashflowItem = {
      id: newCashflowItemId(),
      label: `${row.category} (from bank)`,
      kind: row.kind,
      amount: round2(row.monthlyAverage),
      cadence: "monthly",
      person,
      category: row.category,
      notes: `${AUTO_NOTE} · ${row.txnCount} txns · ${lookbackMonths}mo avg · auto`,
    };
    next.push(item);
    added++;
  }

  return { items: next, replaced, added };
}

export function spendCategoryOptions(
  extraNames?: string[],
): Array<SpendCategory | string> {
  const base: SpendCategory[] = [
    "Salary",
    "Housing",
    "Utilities",
    "Groceries",
    "Transport",
    "Insurance",
    "Health",
    "Subscriptions",
    "Eating out",
    "Shopping",
    "Travel",
    "Entertainment",
    "Transfers",
    "Tax",
    "Investments",
    "Income other",
    "Other",
  ];
  if (!extraNames?.length) return base;
  const seen = new Set<string>(base);
  const out: Array<SpendCategory | string> = [...base];
  for (const n of extraNames) {
    const t = n.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}
