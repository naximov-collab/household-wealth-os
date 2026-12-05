import type { CryptoPosition } from "@investment-tracker/core";
import { listBag } from "@/features/sync/bagStore";

const cryptoBag = listBag<CryptoPosition>("wealth-os-crypto-v1", "positions");

export const loadCryptoPositions = cryptoBag.load;
export const saveCryptoPositions = cryptoBag.save;
export const clearCryptoPositions = cryptoBag.clear;
