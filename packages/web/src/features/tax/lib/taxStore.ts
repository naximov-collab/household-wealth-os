import {
  emptyTaxHousehold,
  type TaxHouseholdInputs,
} from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

const taxBag = defineBag<TaxHouseholdInputs>({
  key: "wealth-os-tax-v1",
  empty: emptyTaxHousehold,
  read: (p) => {
    const parsed = p as unknown as TaxHouseholdInputs;
    if (!Array.isArray(parsed.byPerson)) return null;
    return {
      ...emptyTaxHousehold(parsed.taxYear),
      ...parsed,
      allowances: { ...emptyTaxHousehold().allowances, ...parsed.allowances },
      checklistDone: Array.isArray(parsed.checklistDone) ? parsed.checklistDone : [],
    };
  },
});

export const loadTaxHousehold = taxBag.load;
export const saveTaxHousehold = taxBag.save;
export const clearTaxHousehold = taxBag.clear;
