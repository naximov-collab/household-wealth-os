import type { EquityGrant } from "@investment-tracker/core";
import { listBag } from "@/features/sync/bagStore";

const equityBag = listBag<EquityGrant>("wealth-os-equity-v1", "grants");

export const loadEquityGrants = equityBag.load;
export const saveEquityGrants = equityBag.save;
export const clearEquityGrants = equityBag.clear;
