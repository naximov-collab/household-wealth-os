import {
  DEFAULT_VIEW_ID,
  SANKEY_SCHEMA,
  SANKEY_VIEWS_SCHEMA,
  nowIso,
  type LineKind,
  type SankeyBag,
  type SankeyLine,
  type SankeyViewsStore,
} from "@/features/sankey/lib/sankeyModel";

const STAMP = "2026-08-21T00:00:00.000Z";
const OLD_CASH_PLUG = 20_000;

function line(
  id: string,
  owner: SankeyLine["owner"],
  kind: LineKind,
  label: string,
  amount: number,
  period: SankeyLine["period"],
  channel?: SankeyLine["channel"],
): SankeyLine {
  return { id, owner, kind, label, amount, period, channel, updatedAt: STAMP };
}

function bagOf(lines: SankeyLine[]): SankeyBag {
  return { version: 1, schema: SANKEY_SCHEMA, updatedAt: STAMP, lines };
}

/** Live seed — sheet structure: cash is written income, then reduced as printed. */
export function householdSankeyBag(): SankeyBag {
  // Showcase copy: illustrative figures only (not a real household).
  return bagOf([
    line("let-flat-a", "household", "let-source", "Flat A", 9_600, "annual"),
    line("let-flat-b", "household", "let-source", "Flat B", 8_400, "annual"),
    line("let-annex", "household", "let-source", "Annexe", 6_000, "annual"),
    line("inc-alex-salary", "alex", "salary", "Salary", 52_000, "annual"),
    line("inc-alex-lets", "alex", "lets", "Lets", 12_600, "annual"),
    line("ded-alex-pension", "alex", "pension", "Pension", 5_200, "annual"),
    line("ded-alex-tax", "alex", "tax", "Tax", 11_400, "annual"),
    line("inc-sam-salary", "sam", "salary", "Salary", 41_000, "annual"),
    line("inc-sam-lets", "sam", "lets", "Lets", 12_600, "annual"),
    line("inc-sam-cash", "sam", "cash", "Cash", 36_000, "annual"),
    line("ded-sam-cash", "sam", "cash-reduction", "Reduction", 6_000, "annual"),
    line("ded-sam-tax", "sam", "tax", "Tax", 8_900, "annual"),
    line("exp-alex-mortgage-1", "alex", "expense", "Mortgage", 1_150, "monthly", "bank"),
    line("exp-alex-mortgage-2", "alex", "expense", "Mortgage (2)", 520, "monthly", "bank"),
    line("exp-alex-energy", "alex", "expense", "Energy", 120, "monthly", "bank"),
    line("exp-alex-saving", "alex", "expense", "Saving", 200, "monthly", "bank"),
    line("exp-alex-broadband", "alex", "expense", "Broadband", 35, "monthly", "bank"),
    line("exp-alex-loan", "alex", "expense", "Loan", 500, "monthly", "bank"),
    line("exp-sam-groceries", "sam", "expense", "Groceries", 650, "monthly", "cash"),
    line("exp-sam-childcare", "sam", "expense", "Childcare", 700, "monthly", "cash"),
    line("exp-sam-council", "sam", "expense", "Council tax", 180, "monthly", "cash"),
    line("exp-sam-transport", "sam", "expense", "Transport", 150, "monthly", "cash"),
    line("exp-sam-card", "sam", "expense", "Credit card", 400, "monthly", "cash"),
  ]);
}

/** In-memory demo — round figures, never written to Live. */
export function demoSankeyBag(): SankeyBag {
  return bagOf([
    line("let-oak", "household", "let-source", "Oak", 6_000, "annual"),
    line("let-lake", "household", "let-source", "Lake", 6_000, "annual"),
    line("inc-alex-salary", "alex", "salary", "Salary", 48_000, "annual"),
    line("inc-alex-lets", "alex", "lets", "Lets", 6_000, "annual"),
    line("ded-alex-pension", "alex", "pension", "Pension", 6_000, "annual"),
    line("ded-alex-tax", "alex", "tax", "Tax", 9_000, "annual"),
    line("inc-sam-salary", "sam", "salary", "Salary", 36_000, "annual"),
    line("inc-sam-lets", "sam", "lets", "Lets", 6_000, "annual"),
    line("inc-sam-cash", "sam", "cash", "Cash", 6_000, "annual"),
    line("ded-sam-cash", "sam", "cash-reduction", "Reduction", 0, "annual"),
    line("ded-sam-tax", "sam", "tax", "Tax", 7_200, "annual"),
    line("exp-alex-rent", "alex", "expense", "Rent", 1_200, "monthly", "bank"),
    line("exp-alex-bills", "alex", "expense", "Bills", 400, "monthly", "bank"),
    line("exp-sam-food", "sam", "expense", "Food", 600, "monthly", "cash"),
    line("exp-sam-travel", "sam", "expense", "Travel", 250, "monthly", "cash"),
  ]);
}

const CORE_KINDS: LineKind[] = [
  "salary",
  "lets",
  "cash",
  "cash-reduction",
  "pension",
  "tax",
];

export function coreTemplate(): SankeyLine[] {
  return householdSankeyBag().lines.filter((l) => CORE_KINDS.includes(l.kind));
}

/** One-time: replace the old cash plug and attach the sheet reduction. */
export function migrateSankeyBag(bag: SankeyBag): SankeyBag {
  if ((bag.schema ?? 1) >= SANKEY_SCHEMA) {
    return { ...bag, schema: SANKEY_SCHEMA };
  }
  const deleted = bag.deletedIds ?? {};
  const cash = bag.lines.find((l) => l.id === "inc-sam-cash");
  const wasPlug = cash != null && Math.abs(cash.amount - OLD_CASH_PLUG) < 1e-6;
  let lines = bag.lines.map((l) =>
    l.id === "inc-sam-cash" && wasPlug ? { ...l, amount: 36_000 } : l,
  );
  if (!lines.some((l) => l.id === "ded-sam-cash") && !deleted["ded-sam-cash"]) {
    const cut = householdSankeyBag().lines.find((l) => l.id === "ded-sam-cash");
    if (cut) {
      lines = [...lines, wasPlug ? cut : { ...cut, amount: 0 }];
    }
  }
  return { ...bag, schema: SANKEY_SCHEMA, lines };
}

function viewsFromBag(bag: SankeyBag, id: string, name: string): SankeyViewsStore {
  return {
    version: 1,
    schema: SANKEY_VIEWS_SCHEMA,
    updatedAt: nowIso(),
    views: [
      {
        id,
        name,
        updatedAt: bag.updatedAt,
        lines: bag.lines,
        deletedIds: bag.deletedIds,
      },
    ],
  };
}

export function householdViewsStore(): SankeyViewsStore {
  return viewsFromBag(householdSankeyBag(), DEFAULT_VIEW_ID, "Household");
}

export function demoViewsStore(): SankeyViewsStore {
  return viewsFromBag(demoSankeyBag(), "view-demo", "Demo household");
}
