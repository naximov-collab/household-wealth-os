import type { ClearanceIntent } from "@investment-tracker/engine";
import { listBag } from "@/features/sync/bagStore";

export type JournalAction =
  | "hold"
  | "buy"
  | "sell"
  | "swing-sell"
  | "swing-buy"
  | "trim"
  | "add";

export type JournalOutcome =
  | "pending"
  | "right"
  | "wrong"
  | "lucky"
  | "unlucky";

export type JournalEntry = {
  id: string;
  symbol: string;
  stockName?: string;
  owner: string;
  account: string;
  action: JournalAction;
  /** Size note — e.g. "25% swing slice" or a share count. */
  sizeNote: string;
  thesis: string;
  invalidation: string;
  horizon: string;
  expectedOutcome: string;
  clearanceId?: string;
  /** HL trade reference matched after import. */
  hlReference?: string;
  /** Fill / decision price used for swing scoring and HL match. */
  priceGbp?: number;
  reviewOn?: string;
  outcome: JournalOutcome;
  createdAt: string;
  updatedAt: string;
};

const journalBag = listBag<JournalEntry>(
  "wealth-os-decision-journal-v1",
  "rows",
);

export const loadJournal = journalBag.load;
export const saveJournal = journalBag.save;
export const clearJournalBag = journalBag.clear;

export function newJournalId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `jnl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function intentToJournalAction(
  intent: ClearanceIntent | string,
): JournalAction {
  if (intent === "swing-sell" || intent === "swing-buy") return intent;
  if (intent === "buy" || intent === "sell") return intent;
  return "hold";
}
