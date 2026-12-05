import { describe, expect, it } from "vitest";
import {
  emptyCategoryBook,
  merchantKey,
  previewCategoryApply,
  buildActiveCategoryRules,
  upsertCustomCategory,
  addLearnedRule,
} from "../src/categoryBook";
import {
  renameOrMergeCustomCategory,
  mergeCustomCategory,
  deleteCustomCategoryMoving,
  remapCategoryLabels,
  countCategoryLabels,
  orphanCategoryNames,
  remapCategoryNameInBook,
} from "../src/categoryManage";
import { categoriseDescription } from "../src/categoriseSpend";
import type { BankTransaction } from "../src/banking";

describe("merchantKey", () => {
  it("normalises refs so similar merchants match", () => {
    expect(merchantKey("TESCO STORES 3847 LONDON")).toBe("tesco stores");
    expect(merchantKey("TESCO STORES 9912 CROYDON")).toBe("tesco stores");
    expect(merchantKey("WAITROSE 1234")).toBe("waitrose");
    expect(merchantKey("WAITROSE 99")).toBe("waitrose");
  });
});

describe("previewCategoryApply", () => {
  const txns: BankTransaction[] = [
    {
      id: "1",
      accountId: "a",
      date: "2026-01-01",
      description: "WAITROSE 1234",
      amount: -40,
      category: "Other",
    },
    {
      id: "2",
      accountId: "a",
      date: "2026-02-01",
      description: "WAITROSE 5678",
      amount: -55,
      category: "Shopping",
    },
    {
      id: "3",
      accountId: "a",
      date: "2026-02-02",
      description: "NETFLIX.COM",
      amount: -10,
      category: "Subscriptions",
    },
  ];

  it("matches merchant family and counts changes", () => {
    const p = previewCategoryApply(
      txns,
      txns[0],
      "Groceries",
      "merchant",
      "",
    );
    expect(p.matchCount).toBe(2);
    expect(p.willChange).toBe(2);
    expect(p.matches.map((t) => t.id).sort()).toEqual(["1", "2"]);
  });

  it("exact mode only hits one description", () => {
    const p = previewCategoryApply(
      txns,
      txns[0],
      "Groceries",
      "exact",
      txns[0].description,
    );
    expect(p.matchCount).toBe(1);
  });
});

describe("learned rules", () => {
  it("prefer user learned keyword over default", () => {
    let book = emptyCategoryBook();
    book = addLearnedRule(book, {
      category: "Health",
      mode: "keyword",
      pattern: "tesco",
      kindOut: "bill",
      kindIn: "income",
    });
    const rules = buildActiveCategoryRules(book);
    const r = categoriseDescription("TESCO STORES", -20, rules);
    expect(r.category).toBe("Health");
  });

  it("custom category appears in rules", () => {
    let book = emptyCategoryBook();
    book = upsertCustomCategory(book, {
      id: "c1",
      name: "Kids activities",
      kindOut: "discretionary",
      kindIn: "income",
      keywords: ["soft play", "scouts"],
    });
    const rules = buildActiveCategoryRules(book);
    const r = categoriseDescription("LOCAL SOFT PLAY", -25, rules);
    expect(r.category).toBe("Kids activities");
  });
});

describe("rename / merge / delete categories", () => {
  function bookWithTwoCustoms() {
    let book = emptyCategoryBook();
    book = upsertCustomCategory(book, {
      id: "c1",
      name: "Kids",
      kindOut: "discretionary",
      kindIn: "income",
      keywords: ["soft play"],
    });
    book = upsertCustomCategory(book, {
      id: "c2",
      name: "Kids activities",
      kindOut: "discretionary",
      kindIn: "income",
      keywords: ["scouts"],
    });
    book = addLearnedRule(book, {
      category: "Kids",
      mode: "keyword",
      pattern: "creche",
      kindOut: "discretionary",
      kindIn: "income",
    });
    return book;
  }

  it("renames a custom category and remaps learned rules", () => {
    const result = renameOrMergeCustomCategory(
      bookWithTwoCustoms(),
      "c1",
      "Childcare",
    );
    expect(result.outcome).toBe("renamed");
    expect(result.from).toBe("Kids");
    expect(result.to).toBe("Childcare");
    expect(result.book.custom.find((c) => c.id === "c1")?.name).toBe(
      "Childcare",
    );
    expect(result.book.learned[0]?.category).toBe("Childcare");
  });

  it("merges into another custom when the new name collides", () => {
    const result = renameOrMergeCustomCategory(
      bookWithTwoCustoms(),
      "c1",
      "Kids activities",
    );
    expect(result.outcome).toBe("merged");
    expect(result.removedIds).toEqual(["c1"]);
    expect(result.book.custom.map((c) => c.id)).toEqual(["c2"]);
    const target = result.book.custom[0];
    expect(target.keywords.sort()).toEqual(["scouts", "soft play"]);
    expect(result.book.learned[0]?.category).toBe("Kids activities");
  });

  it("merges into a built-in and unions keyword overrides", () => {
    let book = emptyCategoryBook();
    book = upsertCustomCategory(book, {
      id: "c1",
      name: "Food shops",
      kindOut: "bill",
      kindIn: "income",
      keywords: ["aldi"],
    });
    const result = mergeCustomCategory(book, "c1", "Groceries");
    expect(result.outcome).toBe("merged");
    expect(result.to).toBe("Groceries");
    expect(result.book.custom).toHaveLength(0);
    expect(result.book.builtinKeywordOverrides.Groceries).toContain("aldi");
  });

  it("deletes a custom category and points learned rules at moveTo", () => {
    const result = deleteCustomCategoryMoving(
      bookWithTwoCustoms(),
      "c1",
      "Entertainment",
    );
    expect(result.outcome).toBe("deleted");
    expect(result.to).toBe("Entertainment");
    expect(result.book.custom.map((c) => c.id)).toEqual(["c2"]);
    expect(result.book.learned[0]?.category).toBe("Entertainment");
  });

  it("remaps transaction category labels", () => {
    const txns: BankTransaction[] = [
      {
        id: "1",
        accountId: "a",
        date: "2026-01-01",
        description: "SOFT PLAY",
        amount: -20,
        category: "Kids",
      },
      {
        id: "2",
        accountId: "a",
        date: "2026-01-02",
        description: "TESCO",
        amount: -40,
        category: "Groceries",
      },
    ];
    expect(countCategoryLabels(txns, "Kids")).toBe(1);
    const { rows, changed } = remapCategoryLabels(txns, "Kids", "Childcare");
    expect(changed).toBe(1);
    expect(rows[0].category).toBe("Childcare");
    expect(rows[1].category).toBe("Groceries");
  });

  it("lists orphan names used only on transactions", () => {
    const book = emptyCategoryBook();
    const txns: BankTransaction[] = [
      {
        id: "1",
        accountId: "a",
        date: "2026-01-01",
        description: "X",
        amount: -1,
        category: "Typo Cat",
      },
      {
        id: "2",
        accountId: "a",
        date: "2026-01-02",
        description: "Y",
        amount: -1,
        category: "Typo Cat",
      },
      {
        id: "3",
        accountId: "a",
        date: "2026-01-03",
        description: "Z",
        amount: -1,
        category: "Groceries",
      },
    ];
    const orphans = orphanCategoryNames(book, txns);
    expect(orphans).toEqual([{ name: "Typo Cat", count: 2 }]);
    const remapped = remapCategoryNameInBook(book, "Typo Cat", "Shopping");
    expect(remapped.outcome).toBe("merged");
    expect(remapped.to).toBe("Shopping");
  });
});
