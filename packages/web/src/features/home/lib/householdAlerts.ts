/**
 * Wire core alerts to live React state. Clearance is not a Home reminder.
 */

import {
  buildHouseholdAlerts,
  totalPrivateMark,
  type CashflowBook,
  type EquityGrant,
  type HouseholdAlert,
  type PrivateHolding,
  type TaxHouseholdInputs,
  currentDate,
} from "@investment-tracker/core";
import type { PortfolioSnapshot } from "@/features/markets/lib/portfolioTypes";

export function computeHouseholdAlerts(args: {
  asOf?: string;
  cashBook: CashflowBook;
  equityGrants: EquityGrant[];
  privateHoldings: PrivateHolding[];
  tax: TaxHouseholdInputs;
  snapshot: PortfolioSnapshot | null;
  liquidNetWorth?: number;
  /** Employer shares + ShareSave as fraction of liquid NW (0–1) */
  employerConcentrationPct?: number;
}): HouseholdAlert[] {
  const asOf = args.asOf ?? currentDate();

  return buildHouseholdAlerts({
    asOf,
    cashBook: args.cashBook,
    equityGrants: args.equityGrants,
    privateHoldings: args.privateHoldings,
    tax: args.tax,
    liquidNetWorth: args.liquidNetWorth,
    privateBookValue: totalPrivateMark(args.privateHoldings),
    employerConcentrationPct: args.employerConcentrationPct,
  });
}
