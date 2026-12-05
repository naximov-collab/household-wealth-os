/**
 * Deterministic synthetic household for Demo mode.
 * Numbers are fictional — never mixed with Live storage keys.
 */

import { buildDemoLiabilities } from "./demoAssets";
import { liabilitiesToNetWorthLines } from "./liabilities";
import { gbp } from "./money";
import { sumNetWorth } from "./netWorth";
import type { NetWorthLine, NetWorthSnapshot } from "./types";

const AS_OF = "2026-08-04";

function line(
  partial: Omit<NetWorthLine, "asOf" | "assetValue" | "liabilityValue"> & {
    asset?: number;
    liability?: number;
  },
): NetWorthLine {
  return {
    id: partial.id,
    moduleId: partial.moduleId,
    label: partial.label,
    person: partial.person,
    liquidity: partial.liquidity,
    confidence: partial.confidence,
    asOf: AS_OF,
    assetValue: gbp(partial.asset ?? 0),
    liabilityValue: gbp(partial.liability ?? 0),
  };
}

/** Full demo net-worth lines (all major wealth domains). */
export function buildDemoHouseholdLines(): NetWorthLine[] {
  return [
    line({
      id: "demo-markets-alex",
      moduleId: "markets",
      label: "HL ISA + SIPP (Alex)",
      person: "alex",
      liquidity: "daily",
      confidence: "high",
      asset: 142_500,
    }),
    line({
      id: "demo-markets-sam",
      moduleId: "markets",
      label: "HL ISA + SIPP (Sam)",
      person: "sam",
      liquidity: "daily",
      confidence: "high",
      asset: 68_200,
    }),
    line({
      id: "demo-sharesave",
      moduleId: "equity-comp",
      label: "Employer Sharesave (matures 2028)",
      person: "alex",
      liquidity: "locked",
      confidence: "medium",
      asset: 12_400,
    }),
    line({
      id: "demo-private-northbridge",
      moduleId: "private",
      label: "Crowdcube · Northbridge Cycles (illustrative)",
      person: "alex",
      liquidity: "illiquid",
      confidence: "stale",
      asset: 5_000,
    }),
    line({
      id: "demo-private-oakmere",
      moduleId: "private",
      label: "Crowdcube · Oakmere Robotics (illustrative)",
      person: "joint",
      liquidity: "illiquid",
      confidence: "low",
      asset: 2_500,
    }),
    line({
      id: "demo-crypto",
      moduleId: "crypto",
      label: "Crypto (spot)",
      person: "alex",
      liquidity: "daily",
      confidence: "medium",
      asset: 4_850,
    }),
    line({
      id: "demo-home",
      moduleId: "property",
      label: "Main home (estimated value)",
      person: "joint",
      liquidity: "illiquid",
      confidence: "medium",
      asset: 485_000,
    }),
    line({
      id: "demo-btl",
      moduleId: "property",
      label: "BTL flat (estimated value)",
      person: "joint",
      liquidity: "illiquid",
      confidence: "medium",
      asset: 210_000,
    }),
    line({
      id: "demo-cash",
      moduleId: "cashflow",
      label: "Cash & instant access",
      person: "joint",
      liquidity: "daily",
      confidence: "high",
      asset: 18_600,
    }),
    line({
      id: "demo-mortgage-home",
      moduleId: "liabilities",
      label: "Mortgage · main home",
      person: "joint",
      liquidity: "locked",
      confidence: "high",
      liability: 312_000,
    }),
    line({
      id: "demo-mortgage-btl",
      moduleId: "liabilities",
      label: "Mortgage · BTL",
      person: "joint",
      liquidity: "locked",
      confidence: "high",
      liability: 148_000,
    }),
    line({
      id: "demo-cards",
      moduleId: "liabilities",
      label: "Credit cards",
      person: "joint",
      liquidity: "daily",
      confidence: "high",
      liability: 2_450,
    }),
    line({
      id: "demo-loan",
      moduleId: "liabilities",
      label: "Personal loan",
      person: "alex",
      liquidity: "weekly",
      confidence: "high",
      liability: 6_800,
    }),
    // Same buy-now-pay-later rows Debts lists — not a second invented balance.
    ...liabilitiesToNetWorthLines(
      buildDemoLiabilities().filter((l) => l.kind === "bnpl"),
      AS_OF,
    ),
  ];
}

export function buildDemoNetWorthSnapshot(): NetWorthSnapshot {
  return sumNetWorth(buildDemoHouseholdLines(), AS_OF);
}

/** Demo narrative chips for Home. */
export const DEMO_HOUSEHOLD_META = {
  title: "Demo household",
  subtitle: "Synthetic Alex & Sam — not your finances",
  monthlyIncome: 7_200,
  monthlyEssentials: 4_100,
  runwayMonths: 4.5,
  isaRoomAlex: 8_400,
  isaRoomSam: 12_000,
} as const;
