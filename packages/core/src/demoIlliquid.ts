import type { EquityGrant } from "./equityComp";
import type { PrivateHolding } from "./privateMarkets";

export function buildDemoEquityGrants(): EquityGrant[] {
  return [
    {
      id: "demo-eq-sharesave-2025",
      label: "Employer Sharesave 2025",
      scheme: "sharesave",
      person: "alex",
      startDate: "2025-11-01",
      maturityDate: "2028-11-01",
      optionPrice: 2.85,
      shareMark: 3.4,
      markAsOf: "2026-08-01",
      ticker: "ACME.L",
      quantity: 4200,
      monthlyContribution: 250,
      status: "saving",
      notes: "Demo EquatePlus-style grant",
    },
    {
      id: "demo-eq-sharesave-2023",
      label: "Employer Sharesave 2023",
      scheme: "sharesave",
      person: "alex",
      startDate: "2023-11-01",
      maturityDate: "2026-11-01",
      optionPrice: 2.1,
      shareMark: 3.4,
      markAsOf: "2026-08-01",
      ticker: "ACME.L",
      quantity: 3800,
      monthlyContribution: 200,
      status: "saving",
    },
  ];
}

export function buildDemoPrivateHoldings(): PrivateHolding[] {
  return [
    {
      id: "demo-pv-northbridge",
      company: "Northbridge Cycles",
      platform: "crowdcube",
      person: "alex",
      quantity: 250,
      cost: 5_000,
      mark: 5_000,
      markAsOf: "2024-06-01",
      shareClass: "Ordinary",
      lastRoundNote: "Illustrative — stale mark",
      notes: "Demo Crowdcube",
    },
    {
      id: "demo-pv-oakmere",
      company: "Oakmere Robotics",
      platform: "crowdcube",
      person: "joint",
      quantity: 100,
      cost: 2_500,
      mark: 3_200,
      markAsOf: "2025-09-15",
      shareClass: "A",
      lastRoundNote: "Last known secondary sketch",
      haircutPct: 0.1,
      notes: "Demo with 10% haircut",
    },
  ];
}
