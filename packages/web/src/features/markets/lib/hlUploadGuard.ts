/**
 * Decide whether an HL website CSV can be imported as-is, or the household
 * must confirm the account and the person first.
 */

import {
  inferHlCsvAccountDetail,
  readHlCsvIdentity,
} from "@investment-tracker/engine";
import { OWNERS, type OwnerTag } from "@/features/markets/lib/portfolioTypes";

/** The owner named in an HL client line, when it names exactly one of them. */
export function ownerFromHlClientName(name: string | null | undefined): OwnerTag | null {
  if (!name?.trim()) return null;
  const low = name.toLowerCase();
  const hits = OWNERS.filter((o) => low.includes(o.toLowerCase()));
  return hits.length === 1 ? hits[0] : null;
}

export type HlUploadCheck = {
  clientName: string | null;
  clientNumber: string | null;
  account: "ISA" | "SIPP" | null;
  confidentAccount: boolean;
  fileOwner: OwnerTag | null;
  /** The name on the file is the other person. */
  ownerClash: boolean;
  /** Ask before the rows join anyone's history. */
  needsConfirm: boolean;
};

export function checkHlCsvUpload(text: string, selectedOwner: OwnerTag): HlUploadCheck {
  const id = readHlCsvIdentity(text);
  const acct = inferHlCsvAccountDetail(text);
  const fileOwner = ownerFromHlClientName(id.clientName);
  const ownerClash = fileOwner != null && fileOwner !== selectedOwner;
  return {
    clientName: id.clientName,
    clientNumber: id.clientNumber,
    account: acct.account,
    confidentAccount: acct.confident,
    fileOwner,
    ownerClash,
    needsConfirm: !acct.confident || ownerClash,
  };
}
