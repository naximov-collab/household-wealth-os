/**
 * Household alerts — pure rules over structured snapshots.
 * Educational; not trading or tax advice.
 */

import { daysToMaturity, type EquityGrant } from "./equityComp";
import {
  cashRunwayMonths,
  monthlyEssentials,
  type CashflowBook,
} from "./cashflow";
import { isMarkStale, type PrivateHolding } from "./privateMarkets";
import type { TaxHouseholdInputs } from "./tax";

export type AlertSeverity = "high" | "medium" | "low" | "info";

export interface HouseholdAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  body: string;
  /** App route to act */
  href?: string;
  module?: string;
}

export interface AlertsInput {
  asOf: string;
  cashBook?: CashflowBook;
  equityGrants?: EquityGrant[];
  privateHoldings?: PrivateHolding[];
  tax?: TaxHouseholdInputs;
  /** Net worth for optional concentration notes */
  liquidNetWorth?: number;
  privateBookValue?: number;
  /** Employer shares + ShareSave as fraction of liquid NW (0–1) */
  employerConcentrationPct?: number;
}

export function buildHouseholdAlerts(input: AlertsInput): HouseholdAlert[] {
  const alerts: HouseholdAlert[] = [];
  const asOf = input.asOf;

  if (input.cashBook) {
    const ess = monthlyEssentials(input.cashBook.items);
    const runway = cashRunwayMonths(input.cashBook.cashBalance, ess);
    const target = input.cashBook.emergencyMonthsTarget;
    if (ess > 0 && runway < target) {
      alerts.push({
        id: "cash-runway-low",
        severity: runway < Math.max(1, target * 0.5) ? "high" : "medium",
        title: "Cash runway is below the emergency target",
        body: `About ${runway.toFixed(1)} months of essentials on hand (target ${target}). Open cashflow and decide whether to cut spend or add cash.`,
        href: "/cashflow",
        module: "cashflow",
      });
    }
    if (input.cashBook.items.filter((i) => i.kind === "income").length === 0) {
      alerts.push({
        id: "cash-no-income",
        severity: "low",
        title: "No regular income on the cashflow",
        body: "Add salary or other income so runway and forecasts mean something.",
        href: "/cashflow",
        module: "cashflow",
      });
    }
  }

  for (const g of input.equityGrants ?? []) {
    if (g.status !== "saving" && g.status !== "matured") continue;
    const days = daysToMaturity(g, asOf);
    if (days >= 0 && days <= 90) {
      alerts.push({
        id: `vest-${g.id}`,
        severity: days <= 30 ? "high" : "medium",
        title: `${g.label} matures soon`,
        body: `About ${days} day${days === 1 ? "" : "s"} until ${g.maturityDate}. Open ShareSave and decide whether to exercise.`,
        href: "/equity",
        module: "equity-comp",
      });
    }
    if (days < 0 && g.status === "saving") {
      alerts.push({
        id: `vest-past-${g.id}`,
        severity: "medium",
        title: `${g.label} is past its maturity date`,
        body: "Open ShareSave and mark it matured, exercised, or lapsed.",
        href: "/equity",
        module: "equity-comp",
      });
    }
  }

  for (const h of input.privateHoldings ?? []) {
    if (isMarkStale(h, asOf)) {
      alerts.push({
        id: `private-stale-${h.id}`,
        severity: "low",
        title: `${h.company} valuation is over a year old`,
        body: "Open private holdings and update the mark, or keep it at cost knowing the figure is stale.",
        href: "/private",
        module: "private",
      });
    }
  }

  if (
    input.liquidNetWorth != null &&
    input.liquidNetWorth > 0 &&
    input.privateBookValue != null &&
    input.privateBookValue / input.liquidNetWorth > 0.15
  ) {
    alerts.push({
      id: "private-concentration",
      severity: "medium",
      title: "Private holdings are a large share of spendable wealth",
      body: "Illiquid private holdings exceed about 15% of liquid net worth — the household’s soft cap. Open private holdings if you want to rebalance the picture.",
      href: "/private",
      module: "private",
    });
  }

  if (
    input.employerConcentrationPct != null &&
    input.employerConcentrationPct >= 0.15
  ) {
    const pct = Math.round(input.employerConcentrationPct * 100);
    alerts.push({
      id: "employer-concentration",
      severity: input.employerConcentrationPct >= 0.25 ? "high" : "medium",
      title: "Employer stock is a large share of spendable wealth",
      body: `Employer shares plus ShareSave are about ${pct}% of liquid net worth (the household watches from about 15%). Open Risk if you want to see concentration.`,
      href: "/risk",
      module: "markets",
    });
  }

  if (input.tax) {
    const high = ["isa-fill", "cgt-bed-and-isa", "accountant-pack"];
    const open = high.filter((id) => !input.tax!.checklistDone.includes(id));
    if (open.length > 0) {
      alerts.push({
        id: "tax-checklist",
        severity: "low",
        title: "Tax-year checklist still has open items",
        body: `${open.length} high-priority item${open.length === 1 ? "" : "s"} still open before 5 April. Open tax and tick them off or defer with a note.`,
        href: "/tax",
        module: "tax",
      });
    }
  }

  const order: Record<AlertSeverity, number> = {
    high: 0,
    medium: 1,
    low: 2,
    info: 3,
  };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

export interface CoachInsight {
  id: string;
  headline: string;
  detail: string;
  href?: string;
  tone: "positive" | "neutral" | "caution";
}

export function buildCoachBriefing(input: {
  alerts: HouseholdAlert[];
  netWorth?: number;
  cashRunwayMonths?: number;
  marketsOpenLines?: number;
  hasProperty?: boolean;
  hasDebts?: boolean;
}): CoachInsight[] {
  const insights: CoachInsight[] = [];

  if (input.netWorth != null) {
    insights.push({
      id: "nw",
      headline: "Household net worth is tracked end-to-end",
      detail: `Current picture ≈ £${Math.round(input.netWorth).toLocaleString("en-GB")} (everything you own minus what you owe). Open Home to see where it sits.`,
      href: "/",
      tone: "positive",
    });
  }

  if (input.cashRunwayMonths != null) {
    insights.push({
      id: "runway",
      headline:
        input.cashRunwayMonths >= 3
          ? "Cash runway looks healthy"
          : "Cash runway needs attention",
      detail: `About ${input.cashRunwayMonths.toFixed(1)} months of essentials covered. Open cashflow and add a planned event before a large spend.`,
      href: "/cashflow",
      tone: input.cashRunwayMonths >= 3 ? "positive" : "caution",
    });
  }

  if ((input.marketsOpenLines ?? 0) > 0) {
    insights.push({
      id: "markets",
      headline: "Holdings are on the book",
      detail: `${input.marketsOpenLines} open lines. Open Performance for the return you earned.`,
      href: "/performance",
      tone: "neutral",
    });
  } else {
    insights.push({
      id: "markets-empty",
      headline: "Import Hargreaves Lansdown history when ready",
      detail: "Open Capture and upload the ISA or SIPP Excel for Alex and Sam so net worth and returns have a book behind them.",
      href: "/capture",
      tone: "neutral",
    });
  }

  if (!input.hasProperty || !input.hasDebts) {
    insights.push({
      id: "nw-complete",
      headline: "Complete the net-worth picture",
      detail: "Add property and mortgages or cards so Home shows true equity, not markets alone.",
      href: "/property",
      tone: "neutral",
    });
  }

  const high = input.alerts.filter((a) => a.severity === "high");
  for (const a of high.slice(0, 3)) {
    insights.push({
      id: `alert-${a.id}`,
      headline: a.title,
      detail: a.body,
      href: a.href,
      tone: "caution",
    });
  }

  insights.push({
    id: "stress",
      headline: "Run a stress test before big decisions",
      detail: "Open Plan → Stress. The recession pack shows net worth and runway if markets, house prices, or rates move against you.",
    href: "/plan/stress",
    tone: "neutral",
  });

  insights.push({
    id: "disclaimer",
    headline: "Educational, not advice.",
    detail: "Coach turns your on-device figures into plain English. It does not pick trades or replace a regulated adviser.",
    tone: "neutral",
  });

  return insights;
}
