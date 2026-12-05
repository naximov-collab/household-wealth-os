import type { InvestmentPolicy } from "@investment-tracker/core";
import {
  emptyInvestmentPolicy,
  normalizeInvestmentPolicy,
} from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

export const marketPolicyBag = defineBag<InvestmentPolicy>({
  key: "wealth-os-market-policy-v1",
  empty: emptyInvestmentPolicy,
  read: (p) => normalizeInvestmentPolicy(p),
});

export const loadMarketPolicy = marketPolicyBag.load;
export const saveMarketPolicy = marketPolicyBag.save;
export const clearMarketPolicy = marketPolicyBag.clear;
