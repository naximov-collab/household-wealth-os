import {
  emptyCategoryBook,
  type CategoryBook,
} from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

const categoryBag = defineBag<CategoryBook>({
  key: "wealth-os-categories-v1",
  empty: emptyCategoryBook,
  read: (p) => ({
    custom: Array.isArray(p.custom) ? (p.custom as CategoryBook["custom"]) : [],
    builtinKeywordOverrides:
      p.builtinKeywordOverrides && typeof p.builtinKeywordOverrides === "object"
        ? (p.builtinKeywordOverrides as CategoryBook["builtinKeywordOverrides"])
        : {},
    learned: Array.isArray(p.learned) ? (p.learned as CategoryBook["learned"]) : [],
  }),
  tombstones: true,
});

export const loadCategoryBook = categoryBag.load;
export const saveCategoryBook = categoryBag.save;
export const clearCategoryBook = categoryBag.clear;
