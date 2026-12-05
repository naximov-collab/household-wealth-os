import type { BankingBook } from "./banking";

export function buildDemoBankingBook(): BankingBook {
  const currentId = "demo-ba-current";
  const savingsId = "demo-ba-savings";
  const cardId = "demo-ba-card";
  return {
    accounts: [
      {
        id: currentId,
        label: "Joint current account",
        institution: "Demo Bank",
        type: "current",
        person: "joint",
        balance: 4_250,
        includeInCashBuffer: true,
        asOf: "2026-08-04",
        source: "manual",
      },
      {
        id: savingsId,
        label: "Emergency savings",
        institution: "Demo Bank",
        type: "savings",
        person: "joint",
        balance: 14_350,
        includeInCashBuffer: true,
        asOf: "2026-08-04",
        source: "manual",
      },
      {
        id: cardId,
        label: "Credit card",
        institution: "Demo Card",
        type: "credit_card",
        person: "joint",
        balance: 2_450,
        includeInCashBuffer: false,
        aprPct: 19.9,
        asOf: "2026-08-04",
        source: "manual",
      },
    ],
    transactions: [
      {
        id: "demo-bt-1",
        accountId: currentId,
        date: "2026-08-01",
        description: "ACME LTD SALARY FPS",
        amount: 4_200,
        category: "Salary",
        sourceFile: "demo",
      },
      {
        id: "demo-bt-2",
        accountId: currentId,
        date: "2026-08-02",
        description: "NATIONWIDE MORTGAGE",
        amount: -1_480,
        category: "Housing",
        sourceFile: "demo",
      },
      {
        id: "demo-bt-3",
        accountId: currentId,
        date: "2026-08-03",
        description: "TESCO STORES 2847",
        amount: -86.4,
        category: "Groceries",
        sourceFile: "demo",
      },
      {
        id: "demo-bt-4",
        accountId: currentId,
        date: "2026-08-03",
        description: "NETFLIX.COM",
        amount: -15.99,
        category: "Subscriptions",
        sourceFile: "demo",
      },
      {
        id: "demo-bt-5",
        accountId: currentId,
        date: "2026-08-04",
        description: "TFL TRAVEL CHARGE",
        amount: -12.4,
        category: "Transport",
        sourceFile: "demo",
      },
      {
        id: "demo-bt-6",
        accountId: currentId,
        date: "2026-07-28",
        description: "BRITISH GAS",
        amount: -95,
        category: "Utilities",
        sourceFile: "demo",
      },
    ],
  };
}
