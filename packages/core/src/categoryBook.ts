/**
 * User categories + learned rules for bank spend tagging.
 * User rules win over DEFAULT_CATEGORY_RULES (prepended).
 */

import type { BankTransaction } from "./banking";
import {
  DEFAULT_CATEGORY_RULES,
  type CategoryRule,
  type SpendCategory,
  spendCategoryOptions,
} from "./categoriseSpend";
import type { CashflowKind } from "./cashflow";

export type MatchMode = "merchant" | "exact" | "keyword";

/** User-defined or built-in category definition (settings UI). */
export type CategoryDef = {
  id: string;
  name: string;
  /** Default cashflow kind for outflows */
  kindOut: CashflowKind;
  /** Default kind for inflows */
  kindIn: CashflowKind;
  /** Keyword fragments for auto-match (lowercase ok) */
  keywords: string[];
  /** Built-in taxonomy cannot be deleted */
  builtin: boolean;
};

/** Learned rule from a category apply (always preferred over defaults). */
export type LearnedCategoryRule = {
  id: string;
  category: string;
  mode: MatchMode;
  /** For keyword mode: substring. For merchant/exact stored for display. */
  pattern: string;
  kindOut: CashflowKind;
  kindIn: CashflowKind;
  createdAt: string;
  /** How many txns last applied to */
  lastAppliedCount?: number;
};

export type CategoryBook = {
  /** Extra categories beyond built-ins (name unique) */
  custom: CategoryDef[];
  /** Overrides for built-in keywords (by category name) */
  builtinKeywordOverrides: Record<string, string[]>;
  /** User-learned rules — first match wins among these, then defaults */
  learned: LearnedCategoryRule[];
};

export function emptyCategoryBook(): CategoryBook {
  return {
    custom: [],
    builtinKeywordOverrides: {},
    learned: [],
  };
}

export function newCategoryId(): string {
  return `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function newLearnedRuleId(): string {
  return `lr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const BUILTIN_KINDS: Record<
  string,
  { kindOut: CashflowKind; kindIn: CashflowKind }
> = {
  Salary: { kindOut: "discretionary", kindIn: "income" },
  "Income other": { kindOut: "income", kindIn: "income" },
  Housing: { kindOut: "bill", kindIn: "income" },
  Tax: { kindOut: "bill", kindIn: "income" },
  Utilities: { kindOut: "bill", kindIn: "income" },
  Insurance: { kindOut: "bill", kindIn: "income" },
  Groceries: { kindOut: "bill", kindIn: "income" },
  Transport: { kindOut: "bill", kindIn: "income" },
  Health: { kindOut: "bill", kindIn: "income" },
  Subscriptions: { kindOut: "discretionary", kindIn: "income" },
  "Eating out": { kindOut: "discretionary", kindIn: "income" },
  Shopping: { kindOut: "discretionary", kindIn: "income" },
  Travel: { kindOut: "discretionary", kindIn: "income" },
  Entertainment: { kindOut: "discretionary", kindIn: "income" },
  Investments: { kindOut: "discretionary", kindIn: "income" },
  Transfers: { kindOut: "discretionary", kindIn: "discretionary" },
  Other: { kindOut: "discretionary", kindIn: "income" },
};

/** Built-in category definitions for settings list. */
export function builtinCategoryDefs(
  book?: CategoryBook,
): CategoryDef[] {
  return spendCategoryOptions().map((name) => {
    const base = DEFAULT_CATEGORY_RULES.find((r) => r.category === name);
    const override = book?.builtinKeywordOverrides[name];
    const kinds = BUILTIN_KINDS[name] ?? {
      kindOut: "discretionary" as const,
      kindIn: "income" as const,
    };
    return {
      id: `builtin-${name}`,
      name,
      kindOut: base?.kindOut ?? kinds.kindOut,
      kindIn: base?.kindIn ?? kinds.kindIn,
      keywords: override ?? base?.keywords?.slice() ?? [],
      builtin: true,
    };
  });
}

/** All categories available for dropdowns (built-in + custom). */
export function allCategoryNames(book: CategoryBook): string[] {
  const custom = book.custom.map((c) => c.name.trim()).filter(Boolean);
  const base = spendCategoryOptions() as string[];
  const seen = new Set(base);
  const out = [...base];
  for (const n of custom) {
    if (!seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function resolveCategoryKinds(
  book: CategoryBook,
  name: string,
): { kindOut: CashflowKind; kindIn: CashflowKind } {
  const custom = book.custom.find(
    (c) => c.name.toLowerCase() === name.toLowerCase(),
  );
  if (custom) return { kindOut: custom.kindOut, kindIn: custom.kindIn };
  return (
    BUILTIN_KINDS[name] ?? { kindOut: "discretionary", kindIn: "income" }
  );
}

/**
 * Collapse bank description to a stable "merchant" key for similarity.
 * Strips dates, long numbers, card refs, extra whitespace.
 */
export function merchantKey(description: string): string {
  let s = description.toLowerCase().normalize("NFKD");
  s = s.replace(/[^\w\s&.'/-]/g, " ");
  // short refs like *1234, #99
  s = s.replace(/[*#]\s*\w+/g, " ");
  // dates
  s = s.replace(
    /\b\d{1,2}[\/.-]\d{1,2}([\/.-]\d{2,4})?\b/g,
    " ",
  );
  // drop any token that is mostly digits (store numbers, auth codes)
  const tokens = s
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => !/^\d+$/.test(t) && !/\d{3,}/.test(t));
  // Brand is usually first 1–2 alpha tokens
  const brand = tokens.slice(0, 2).join(" ");
  return brand || tokens.join(" ") || description.toLowerCase().trim();
}

/** Suggest a keyword from a description (first meaningful tokens). */
export function suggestKeyword(description: string): string {
  const key = merchantKey(description);
  const tokens = key.split(" ").filter((t) => t.length > 2);
  if (tokens.length >= 2) return tokens.slice(0, 2).join(" ");
  return tokens[0] ?? key.slice(0, 24);
}

export function matchesMode(
  description: string,
  mode: MatchMode,
  pattern: string,
  sourceDescription?: string,
): boolean {
  const desc = description.trim();
  const pat = pattern.trim();
  if (!pat && mode !== "merchant") return false;
  if (mode === "exact") {
    return desc.toLowerCase() === pat.toLowerCase();
  }
  if (mode === "merchant") {
    const target = merchantKey(sourceDescription ?? pat);
    if (!target) return false;
    return merchantKey(desc) === target;
  }
  // keyword: substring with word-ish boundary for short tokens
  const hay = desc.toLowerCase();
  const kw = pat.toLowerCase();
  if (kw.length <= 2) {
    const re = new RegExp(
      `(?:^|[^a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[^a-z0-9]|$)`,
      "i",
    );
    return re.test(hay);
  }
  return hay.includes(kw);
}

export type CategoryApplyPreview = {
  mode: MatchMode;
  pattern: string;
  category: string;
  /** Source transaction always first when present */
  matches: BankTransaction[];
  matchCount: number;
  alreadyCategory: number;
  willChange: number;
};

/**
 * Preview which transactions would receive a category under the chosen match.
 */
export function previewCategoryApply(
  txns: BankTransaction[],
  source: BankTransaction,
  category: string,
  mode: MatchMode,
  pattern: string,
): CategoryApplyPreview {
  const effectivePattern =
    mode === "merchant"
      ? merchantKey(source.description)
      : mode === "exact"
        ? source.description
        : pattern || suggestKeyword(source.description);

  const matches = txns.filter((t) =>
    matchesMode(
      t.description,
      mode,
      mode === "merchant" ? effectivePattern : effectivePattern,
      source.description,
    ),
  );
  // Ensure source is included
  if (!matches.some((t) => t.id === source.id)) {
    matches.unshift(source);
  } else {
    // put source first
    matches.sort((a, b) =>
      a.id === source.id ? -1 : b.id === source.id ? 1 : 0,
    );
  }

  let alreadyCategory = 0;
  let willChange = 0;
  for (const t of matches) {
    if ((t.category ?? "Other") === category) alreadyCategory++;
    else willChange++;
  }

  return {
    mode,
    pattern: effectivePattern,
    category,
    matches,
    matchCount: matches.length,
    alreadyCategory,
    willChange,
  };
}

/** Apply category to a list of txn ids. */
export function applyCategoryToIds(
  txns: BankTransaction[],
  ids: Set<string>,
  category: string,
): BankTransaction[] {
  return txns.map((t) =>
    ids.has(t.id) ? { ...t, category } : t,
  );
}

/**
 * Build full rule list for categoriseDescription: learned + custom keywords + defaults (with overrides).
 * Learned rules first (most specific user intent).
 */
export function buildActiveCategoryRules(book: CategoryBook): CategoryRule[] {
  const learned: CategoryRule[] = book.learned.map((lr) => ({
    category: lr.category as SpendCategory,
    kindOut: lr.kindOut,
    kindIn: lr.kindIn,
    keywords:
      lr.mode === "keyword"
        ? [lr.pattern]
        : lr.mode === "exact"
          ? [lr.pattern]
          : // merchant: use pattern tokens as keyword phrase
            [lr.pattern],
  }));

  const customRules: CategoryRule[] = book.custom
    .filter((c) => c.keywords.length > 0)
    .map((c) => ({
      category: c.name as SpendCategory,
      kindOut: c.kindOut,
      kindIn: c.kindIn,
      keywords: c.keywords,
    }));

  const defaults: CategoryRule[] = DEFAULT_CATEGORY_RULES.map((r) => {
    const override = book.builtinKeywordOverrides[r.category];
    if (!override) return r;
    return { ...r, keywords: override };
  });

  return [...learned, ...customRules, ...defaults];
}

export function upsertCustomCategory(
  book: CategoryBook,
  def: Omit<CategoryDef, "builtin"> & { builtin?: boolean },
): CategoryBook {
  const name = def.name.trim();
  if (!name) return book;
  // Cannot clash with built-in names when creating custom — treat as keyword override path
  const isBuiltin = (spendCategoryOptions() as string[]).some(
    (b) => b.toLowerCase() === name.toLowerCase(),
  );
  if (isBuiltin) {
    return {
      ...book,
      builtinKeywordOverrides: {
        ...book.builtinKeywordOverrides,
        [name]: def.keywords,
      },
    };
  }
  const existing = book.custom.findIndex(
    (c) => c.id === def.id || c.name.toLowerCase() === name.toLowerCase(),
  );
  const next: CategoryDef = {
    id: def.id || newCategoryId(),
    name,
    kindOut: def.kindOut,
    kindIn: def.kindIn,
    keywords: def.keywords,
    builtin: false,
  };
  if (existing >= 0) {
    const custom = book.custom.slice();
    custom[existing] = next;
    return { ...book, custom };
  }
  return { ...book, custom: [...book.custom, next] };
}

export function removeCustomCategory(
  book: CategoryBook,
  id: string,
): CategoryBook {
  return {
    ...book,
    custom: book.custom.filter((c) => c.id !== id),
    learned: book.learned.filter(
      (lr) =>
        !book.custom.some(
          (c) => c.id === id && c.name === lr.category,
        ),
    ),
  };
}

export function setBuiltinKeywords(
  book: CategoryBook,
  categoryName: string,
  keywords: string[],
): CategoryBook {
  return {
    ...book,
    builtinKeywordOverrides: {
      ...book.builtinKeywordOverrides,
      [categoryName]: keywords,
    },
  };
}

export function addLearnedRule(
  book: CategoryBook,
  rule: Omit<LearnedCategoryRule, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): CategoryBook {
  const next: LearnedCategoryRule = {
    id: rule.id ?? newLearnedRuleId(),
    category: rule.category,
    mode: rule.mode,
    pattern: rule.pattern.trim(),
    kindOut: rule.kindOut,
    kindIn: rule.kindIn,
    createdAt: rule.createdAt ?? new Date().toISOString(),
    lastAppliedCount: rule.lastAppliedCount,
  };
  if (!next.pattern) return book;
  // Dedupe same mode+pattern
  const learned = book.learned.filter(
    (lr) =>
      !(
        lr.mode === next.mode &&
        lr.pattern.toLowerCase() === next.pattern.toLowerCase()
      ),
  );
  return { ...book, learned: [next, ...learned] };
}

export function removeLearnedRule(
  book: CategoryBook,
  id: string,
): CategoryBook {
  return { ...book, learned: book.learned.filter((lr) => lr.id !== id) };
}
