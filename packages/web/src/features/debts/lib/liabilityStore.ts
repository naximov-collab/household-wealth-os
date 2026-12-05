import type { LiabilityRecord } from "@investment-tracker/core";
import { listBag } from "@/features/sync/bagStore";

const liabilityBag = listBag<LiabilityRecord>(
  "wealth-os-liabilities-v1",
  "liabilities",
);

export const loadLiabilities = liabilityBag.load;
export const saveLiabilities = liabilityBag.save;
