/**
 * Rename / merge / delete category book ops + remapping helpers.
 * Re-exported from categoryBook.ts so importers stay stable.
 */

import {
  DEFAULT_CATEGORY_RULES,
  spendCategoryOptions,
} from "./categoriseSpend";
import {
  allCategoryNames,
  setBuiltinKeywords,
  type CategoryBook,
} from "./categoryBook";

/** Case-insensitive category name equality. */
export function sameCategoryName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Remap `category` on rows (bank txns or cashflow plan items).
 * Empty / missing category is treated as "Other".
 */
export function remapCategoryLabels<T extends { category?: string }>(
  rows: T[],
  from: string,
  to: string,
): { rows: T[]; changed: number } {
  const fromKey = from.trim().toLowerCase();
  const toName = to.trim();
  if (!fromKey || !toName || fromKey === toName.toLowerCase()) {
    return { rows, changed: 0 };
  }
  let changed = 0;
  const next = rows.map((r) => {
    const cur = (r.category ?? "Other").trim();
    if (cur.toLowerCase() !== fromKey) return r;
    changed += 1;
    return { ...r, category: toName };
  });
  return { rows: next, changed };
}

export function countCategoryLabels(
  rows: { category?: string }[],
  name: string,
): number {
  const key = name.trim().toLowerCase();
  if (!key) return 0;
  let n = 0;
  for (const r of rows) {
    if ((r.category ?? "Other").trim().toLowerCase() === key) n += 1;
  }
  return n;
}

/** Category names that appear on rows but are not in the book (built-in or custom). */
export function orphanCategoryNames(
  book: CategoryBook,
  rows: { category?: string }[],
): { name: string; count: number }[] {
  const known = new Set(
    allCategoryNames(book).map((n) => n.trim().toLowerCase()),
  );
  const counts = new Map<string, { name: string; count: number }>();
  for (const r of rows) {
    const raw = (r.category ?? "Other").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (known.has(key)) continue;
    const prev = counts.get(key);
    if (prev) prev.count += 1;
    else counts.set(key, { name: raw, count: 1 });
  }
  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}

export type CategoryMoveOutcome = "renamed" | "merged" | "deleted" | "noop";

export type CategoryMoveResult = {
  book: CategoryBook;
  from: string;
  to: string;
  outcome: CategoryMoveOutcome;
  removedIds: string[];
};

function canonicalCategoryName(
  book: CategoryBook,
  name: string,
): string | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  const builtin = (spendCategoryOptions() as string[]).find(
    (b) => b.toLowerCase() === key,
  );
  if (builtin) return builtin;
  const custom = book.custom.find((c) => c.name.toLowerCase() === key);
  return custom?.name ?? name.trim();
}

function remapLearnedCategory(
  book: CategoryBook,
  from: string,
  to: string,
): CategoryBook {
  const fromKey = from.trim().toLowerCase();
  const toName = to.trim();
  if (!fromKey || !toName || fromKey === toName.toLowerCase()) return book;
  return {
    ...book,
    learned: book.learned.map((lr) =>
      lr.category.trim().toLowerCase() === fromKey
        ? { ...lr, category: toName }
        : lr,
    ),
  };
}

function mergeKeywordLists(a: string[], b: string[]): string[] {
  const seen = new Set(a.map((k) => k.toLowerCase()));
  const out = a.slice();
  for (const k of b) {
    const t = k.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

function absorbKeywordsIntoTarget(
  book: CategoryBook,
  targetName: string,
  keywords: string[],
): CategoryBook {
  if (keywords.length === 0) return book;
  const builtins = spendCategoryOptions() as string[];
  const isBuiltin = builtins.some(
    (b) => b.toLowerCase() === targetName.toLowerCase(),
  );
  if (isBuiltin) {
    const existing =
      book.builtinKeywordOverrides[targetName] ??
      DEFAULT_CATEGORY_RULES.find(
        (r) => r.category === targetName,
      )?.keywords?.slice() ??
      [];
    return setBuiltinKeywords(
      book,
      targetName,
      mergeKeywordLists(existing, keywords),
    );
  }
  const idx = book.custom.findIndex(
    (c) => c.name.toLowerCase() === targetName.toLowerCase(),
  );
  if (idx < 0) return book;
  const custom = book.custom.slice();
  custom[idx] = {
    ...custom[idx],
    keywords: mergeKeywordLists(custom[idx].keywords, keywords),
  };
  return { ...book, custom };
}

/**
 * Rename a custom category. If the new name collides with a built-in or
 * another custom category, merges into that target instead (keywords union,
 * learned rules remapped, source removed).
 */
export function renameOrMergeCustomCategory(
  book: CategoryBook,
  id: string,
  newNameRaw: string,
): CategoryMoveResult {
  const source = book.custom.find((c) => c.id === id);
  if (!source) {
    return { book, from: "", to: "", outcome: "noop", removedIds: [] };
  }
  const newName = newNameRaw.trim();
  if (!newName) {
    return {
      book,
      from: source.name,
      to: source.name,
      outcome: "noop",
      removedIds: [],
    };
  }
  const from = source.name;
  if (sameCategoryName(from, newName)) {
    if (from === newName) {
      return { book, from, to: from, outcome: "noop", removedIds: [] };
    }
    let next: CategoryBook = {
      ...book,
      custom: book.custom.map((c) =>
        c.id === id ? { ...c, name: newName } : c,
      ),
    };
    next = remapLearnedCategory(next, from, newName);
    return { book: next, from, to: newName, outcome: "renamed", removedIds: [] };
  }

  const builtins = spendCategoryOptions() as string[];
  const builtinHit = builtins.find(
    (b) => b.toLowerCase() === newName.toLowerCase(),
  );
  const customHit = book.custom.find(
    (c) => c.id !== id && c.name.toLowerCase() === newName.toLowerCase(),
  );
  if (builtinHit || customHit) {
    return mergeCustomCategory(book, id, builtinHit ?? customHit!.name);
  }

  let next: CategoryBook = {
    ...book,
    custom: book.custom.map((c) =>
      c.id === id ? { ...c, name: newName } : c,
    ),
  };
  next = remapLearnedCategory(next, from, newName);
  return { book: next, from, to: newName, outcome: "renamed", removedIds: [] };
}

/**
 * Merge a custom category into a target (built-in or another custom).
 * Unions keywords, remaps learned rules, removes the source.
 */
export function mergeCustomCategory(
  book: CategoryBook,
  sourceId: string,
  targetNameRaw: string,
): CategoryMoveResult {
  const source = book.custom.find((c) => c.id === sourceId);
  if (!source) {
    return { book, from: "", to: "", outcome: "noop", removedIds: [] };
  }
  const targetName = canonicalCategoryName(book, targetNameRaw);
  if (!targetName || sameCategoryName(source.name, targetName)) {
    return {
      book,
      from: source.name,
      to: source.name,
      outcome: "noop",
      removedIds: [],
    };
  }
  const known = allCategoryNames(book).some((n) =>
    sameCategoryName(n, targetName),
  );
  if (!known) {
    return {
      book,
      from: source.name,
      to: source.name,
      outcome: "noop",
      removedIds: [],
    };
  }

  let next = absorbKeywordsIntoTarget(book, targetName, source.keywords);
  next = {
    ...next,
    custom: next.custom.filter((c) => c.id !== sourceId),
  };
  next = remapLearnedCategory(next, source.name, targetName);
  return {
    book: next,
    from: source.name,
    to: targetName,
    outcome: "merged",
    removedIds: [sourceId],
  };
}

/**
 * Delete a custom category and point learned rules at `moveTo` (default Other).
 * Caller remaps matched transactions / plan items with {@link remapCategoryLabels}.
 */
export function deleteCustomCategoryMoving(
  book: CategoryBook,
  id: string,
  moveToRaw = "Other",
): CategoryMoveResult {
  const source = book.custom.find((c) => c.id === id);
  if (!source) {
    return { book, from: "", to: "", outcome: "noop", removedIds: [] };
  }
  const moveTo =
    (canonicalCategoryName(book, moveToRaw) ?? moveToRaw.trim()) || "Other";
  if (sameCategoryName(source.name, moveTo)) {
    const fallback = sameCategoryName(moveTo, "Other") ? "Transfers" : "Other";
    return deleteCustomCategoryMoving(book, id, fallback);
  }
  let next: CategoryBook = {
    ...book,
    custom: book.custom.filter((c) => c.id !== id),
  };
  next = remapLearnedCategory(next, source.name, moveTo);
  return {
    book: next,
    from: source.name,
    to: moveTo,
    outcome: "deleted",
    removedIds: [id],
  };
}

/**
 * Remap an orphan (or any) category label in the book without removing a def.
 * Used when tidying transaction-only names into a real category.
 */
export function remapCategoryNameInBook(
  book: CategoryBook,
  from: string,
  toRaw: string,
): CategoryMoveResult {
  const to = canonicalCategoryName(book, toRaw);
  if (!from.trim() || !to || sameCategoryName(from, to)) {
    return {
      book,
      from: from.trim(),
      to: from.trim(),
      outcome: "noop",
      removedIds: [],
    };
  }
  const next = remapLearnedCategory(book, from, to);
  return {
    book: next,
    from: from.trim(),
    to,
    outcome: "merged",
    removedIds: [],
  };
}
