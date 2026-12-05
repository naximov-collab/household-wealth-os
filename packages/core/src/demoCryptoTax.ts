import type { CryptoPosition } from "./crypto";
import {
  DEFAULT_TAX_ALLOWANCES_2025_26,
  type TaxHouseholdInputs,
} from "./tax";

export function buildDemoCryptoPositions(): CryptoPosition[] {
  return [
    {
      id: "demo-btc",
      asset: "BTC",
      label: "Bitcoin",
      quantity: 0.12,
      costGbp: 3_200,
      priceGbp: 52_000,
      venue: "Exchange",
      person: "alex",
      markAsOf: "2026-08-01",
    },
    {
      id: "demo-eth",
      asset: "ETH",
      label: "Ethereum",
      quantity: 1.4,
      costGbp: 1_650,
      priceGbp: 2_400,
      venue: "Exchange",
      person: "alex",
      markAsOf: "2026-08-01",
    },
  ];
}

export function buildDemoTaxHousehold(): TaxHouseholdInputs {
  return {
    taxYear: "2025-26",
    allowances: { ...DEFAULT_TAX_ALLOWANCES_2025_26 },
    byPerson: [
      {
        person: "alex",
        employmentIncome: 78_000,
        dividendIncome: 420,
        realisedCgt: 1_200,
        cryptoGains: 400,
        isaSubscribed: 11_600,
        pensionContributions: 6_000,
        rentalProfit: 2_400,
      },
      {
        person: "sam",
        employmentIncome: 52_000,
        dividendIncome: 180,
        realisedCgt: 0,
        cryptoGains: 0,
        isaSubscribed: 8_000,
        pensionContributions: 3_500,
        rentalProfit: 0,
      },
    ],
    checklistDone: ["pension-relief"],
  };
}
