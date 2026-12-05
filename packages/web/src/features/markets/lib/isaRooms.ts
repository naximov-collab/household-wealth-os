/**
 * Map Tax foresight ISA subscriptions into deployment routing rooms.
 */

import type { PersonIsaRoom, TaxHouseholdInputs } from "@investment-tracker/core";

const PERSON_LABEL: Record<string, string> = {
  alex: "Alex",
  sam: "Sam",
};

/** Build PersonIsaRoom[] from Tax household inputs (skips joint). */
export function isaRoomsFromTax(inputs: TaxHouseholdInputs): PersonIsaRoom[] {
  return inputs.byPerson
    .filter((p) => p.person !== "joint")
    .map((p) => ({
      personId: PERSON_LABEL[p.person] ?? p.person,
      subscribedGbp: Math.max(0, p.isaSubscribed ?? 0),
    }));
}
