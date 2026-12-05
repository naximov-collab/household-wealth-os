/**
 * Demo Property + Liability records (same synthetic household as demo net worth).
 * Used by Live-off demo UI; never written to Live storage keys.
 */

import type { LiabilityRecord } from "./liabilities";
import type { PropertyRecord } from "./property";

const AS_OF = "2026-08-04";

export const DEMO_PROPERTY_ID_HOME = "demo-prop-home";
export const DEMO_PROPERTY_ID_BTL = "demo-prop-btl";
export const DEMO_LIABILITY_ID_HOME_MORTGAGE = "demo-debt-mortgage-home";
export const DEMO_LIABILITY_ID_BTL_MORTGAGE = "demo-debt-mortgage-btl";

export function buildDemoProperties(): PropertyRecord[] {
  return [
    {
      id: DEMO_PROPERTY_ID_HOME,
      label: "Main home",
      kind: "main_home",
      person: "joint",
      ownershipPct: 100,
      purchasePrice: 320_000,
      purchaseDate: "2018-06-15",
      estimatedValue: 485_000,
      valueAsOf: AS_OF,
      linkedLiabilityId: DEMO_LIABILITY_ID_HOME_MORTGAGE,
      notes: "Demo only",
    },
    {
      id: DEMO_PROPERTY_ID_BTL,
      label: "BTL flat",
      kind: "btl",
      person: "joint",
      ownershipPct: 100,
      purchasePrice: 175_000,
      purchaseDate: "2021-03-01",
      estimatedValue: 210_000,
      valueAsOf: AS_OF,
      monthlyRent: 1_150,
      monthlyCosts: 280,
      linkedLiabilityId: DEMO_LIABILITY_ID_BTL_MORTGAGE,
      notes: "Demo only",
    },
  ];
}

export function buildDemoLiabilities(): LiabilityRecord[] {
  return [
    {
      id: DEMO_LIABILITY_ID_HOME_MORTGAGE,
      label: "Mortgage · main home",
      kind: "mortgage",
      person: "joint",
      balance: 312_000,
      aprPct: 4.2,
      minPayment: 1_480,
      termMonths: 264,
      linkedPropertyId: DEMO_PROPERTY_ID_HOME,
    },
    {
      id: DEMO_LIABILITY_ID_BTL_MORTGAGE,
      label: "Mortgage · BTL",
      kind: "mortgage",
      person: "joint",
      balance: 148_000,
      aprPct: 5.1,
      minPayment: 820,
      termMonths: 216,
      linkedPropertyId: DEMO_PROPERTY_ID_BTL,
    },
    {
      id: "demo-debt-cards",
      label: "Credit cards",
      kind: "credit_card",
      person: "joint",
      balance: 2_450,
      aprPct: 19.9,
      minPayment: 75,
    },
    {
      id: "demo-debt-loan",
      label: "Personal loan",
      kind: "loan",
      person: "alex",
      balance: 6_800,
      aprPct: 7.5,
      minPayment: 210,
      termMonths: 36,
    },
    {
      id: "demo-debt-monzo-flex",
      label: "Monzo Flex",
      kind: "bnpl",
      person: "alex",
      balance: 480,
      aprPct: 0,
      minPayment: 160,
      termMonths: 3,
      notes: "Demo · 3× equal instalments",
    },
  ];
}
