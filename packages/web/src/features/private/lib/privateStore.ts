import type { PrivateHolding } from "@investment-tracker/core";
import { listBag } from "@/features/sync/bagStore";

const privateBag = listBag<PrivateHolding>("wealth-os-private-v1", "holdings");

export const loadPrivateHoldings = privateBag.load;
export const savePrivateHoldings = privateBag.save;
export const clearPrivateHoldings = privateBag.clear;
