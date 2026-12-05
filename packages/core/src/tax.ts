/**
 * M8 Tax foresight (UK) — educational bands & checklist only.
 * Not a tax return. Allowances are user-overridable defaults.
 */

import { round2 } from "./money";
import type { PersonId } from "./types";

/** UK tax year label e.g. 2025-26 */
export type TaxYearId = string;

export interface TaxAllowances {
  /** Personal allowance £ */
  personalAllowance: number;
  /** Dividend allowance £ */
  dividendAllowance: number;
  /** Capital gains annual exempt amount £ (per person) */
  cgtAnnualExempt: number;
  /** ISA annual subscription limit £ */
  isaAnnualLimit: number;
}

/** Defaults illustrative for planning UI — user can override. */
export const DEFAULT_TAX_ALLOWANCES_2025_26: TaxAllowances = {
  personalAllowance: 12_570,
  dividendAllowance: 500,
  cgtAnnualExempt: 3_000,
  isaAnnualLimit: 20_000,
};

export interface TaxPersonInputs {
  person: PersonId;
  /** Rough employment / PAYE income YTD or annual estimate */
  employmentIncome: number;
  /** Dividend income estimate (taxable wrappers) */
  dividendIncome: number;
  /** Realised CGT gains YTD (markets) */
  realisedCgt: number;
  /** Crypto disposal gains estimate */
  cryptoGains: number;
  /** ISA subscribed this tax year */
  isaSubscribed: number;
  /** Pension contributions (for note only) */
  pensionContributions: number;
  /** Rental profit sketch (BTL) */
  rentalProfit: number;
  notes?: string;
}

export interface TaxHouseholdInputs {
  taxYear: TaxYearId;
  allowances: TaxAllowances;
  byPerson: TaxPersonInputs[];
  /** Checklist completion ids */
  checklistDone: string[];
}

export interface AllowanceBar {
  id: string;
  person: PersonId;
  label: string;
  used: number;
  limit: number;
  remaining: number;
  /** 0–1+ overshoot */
  usedRatio: number;
  tone: "ok" | "warn" | "over";
}

export interface TaxChecklistItem {
  id: string;
  label: string;
  detail: string;
  /** Rough priority before 5 April */
  priority: "high" | "medium" | "low";
}

export interface TaxForesightReport {
  taxYear: TaxYearId;
  allowances: TaxAllowances;
  bars: AllowanceBar[];
  checklist: TaxChecklistItem[];
  /** Plain educational notes */
  notes: string[];
}

function bar(
  id: string,
  person: PersonId,
  label: string,
  used: number,
  limit: number,
): AllowanceBar {
  // A net loss / negative entry cannot add headroom to an allowance
  const usedForLimit = Math.max(0, used);
  const remaining = round2(Math.max(0, limit - usedForLimit));
  const usedRatio = limit > 0 ? usedForLimit / limit : 0;
  let tone: AllowanceBar["tone"] = "ok";
  if (usedRatio >= 1) tone = "over";
  else if (usedRatio >= 0.8) tone = "warn";
  return {
    id,
    person,
    label,
    used: round2(used),
    limit,
    remaining,
    usedRatio,
    tone,
  };
}

export function buildTaxChecklist(taxYear: TaxYearId): TaxChecklistItem[] {
  return [
    {
      id: "isa-fill",
      label: "Use remaining ISA allowance",
      detail: `Check ISA room before 5 April (${taxYear}). Unused allowance does not roll over.`,
      priority: "high",
    },
    {
      id: "cgt-bed-and-isa",
      label: "Review CGT annual exempt amount",
      detail: "Realise gains up to AEA if useful; record disposals. Not advice.",
      priority: "high",
    },
    {
      id: "dividend-allowance",
      label: "Check dividend allowance usage",
      detail: "Dividends outside ISAs/SIPPs may use the small dividend allowance.",
      priority: "medium",
    },
    {
      id: "crypto-disposals",
      label: "List crypto disposals",
      detail: "Keep cost basis and disposal proceeds for any sales/trades this year.",
      priority: "medium",
    },
    {
      id: "rental-records",
      label: "BTL income & costs pack",
      detail: "Gather rent, finance costs, and allowable expenses if you have property.",
      priority: "medium",
    },
    {
      id: "pension-relief",
      label: "Pension contribution notes",
      detail: "Note SIPP/workplace contributions for relief and annual allowance.",
      priority: "low",
    },
    {
      id: "accountant-pack",
      label: "Export figures for accountant",
      detail: "Use module summaries (markets realised, crypto, rental sketch) — not a filing.",
      priority: "high",
    },
  ];
}

/**
 * Build foresight report from per-person manual inputs.
 * Gains/dividends are user-entered aggregates (later: pre-fill from modules).
 */
export function buildTaxForesightReport(
  inputs: TaxHouseholdInputs,
): TaxForesightReport {
  const bars: AllowanceBar[] = [];
  const notes: string[] = [];

  for (const p of inputs.byPerson) {
    if (p.person === "joint") continue; // tax is personal in UK

    bars.push(
      bar(
        `${p.person}-isa`,
        p.person,
        "ISA subscription",
        p.isaSubscribed,
        inputs.allowances.isaAnnualLimit,
      ),
    );
    bars.push(
      bar(
        `${p.person}-cgt`,
        p.person,
        "CGT (shares + crypto sketch)",
        p.realisedCgt + p.cryptoGains,
        inputs.allowances.cgtAnnualExempt,
      ),
    );
    bars.push(
      bar(
        `${p.person}-div`,
        p.person,
        "Dividend income (taxable)",
        p.dividendIncome,
        inputs.allowances.dividendAllowance,
      ),
    );

    if (p.employmentIncome > inputs.allowances.personalAllowance) {
      notes.push(
        `${labelPerson(p.person)}: employment estimate above personal allowance — higher-rate planning may apply (illustrative).`,
      );
    }
    if (p.rentalProfit > 0) {
      notes.push(
        `${labelPerson(p.person)}: rental profit sketch £${Math.round(p.rentalProfit).toLocaleString("en-GB")} — finance cost rules may apply.`,
      );
    }
    if (p.cryptoGains > 0) {
      notes.push(
        `${labelPerson(p.person)}: crypto gains included in CGT headroom bar.`,
      );
    }
  }

  notes.push(
    "This is educational planning only — not tax advice and not an HMRC filing.",
  );

  return {
    taxYear: inputs.taxYear,
    allowances: inputs.allowances,
    bars,
    checklist: buildTaxChecklist(inputs.taxYear),
    notes,
  };
}

function labelPerson(p: PersonId): string {
  if (p === "alex") return "Alex";
  if (p === "sam") return "Sam";
  return "Joint";
}

/** Current UK tax year for a given date (6 Apr → 5 Apr). */
export function taxYearForDate(d: Date = new Date()): TaxYearId {
  const y = d.getFullYear();
  const m = d.getMonth(); // 0-based
  const day = d.getDate();
  // Before 6 April → previous tax year start
  if (m < 3 || (m === 3 && day < 6)) {
    return `${y - 1}-${String(y).slice(2)}`;
  }
  return `${y}-${String(y + 1).slice(2)}`;
}

export function emptyTaxPerson(person: PersonId): TaxPersonInputs {
  return {
    person,
    employmentIncome: 0,
    dividendIncome: 0,
    realisedCgt: 0,
    cryptoGains: 0,
    isaSubscribed: 0,
    pensionContributions: 0,
    rentalProfit: 0,
  };
}

export function emptyTaxHousehold(taxYear?: TaxYearId): TaxHouseholdInputs {
  return {
    taxYear: taxYear ?? taxYearForDate(),
    allowances: { ...DEFAULT_TAX_ALLOWANCES_2025_26 },
    byPerson: [emptyTaxPerson("alex"), emptyTaxPerson("sam")],
    checklistDone: [],
  };
}
