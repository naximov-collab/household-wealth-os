/** Household income → spend Sankey. Amounts are data, not docs. */

export const SANKEY_KEY = "wealth-os-sankey-v1";
export const SANKEY_UI_KEY = "wealth-os-sankey-ui-v1";
export const SANKEY_SCHEMA = 2;
export const SANKEY_VIEWS_SCHEMA = 3;

export const DEFAULT_VIEW_ID = "view-household";

export const PERSONS = ["alex", "sam"] as const;
export type PersonId = (typeof PERSONS)[number];

export const PERSON_NAME: Record<PersonId, string> = {
  alex: "Alex",
  sam: "Sam",
};

export type LineKind =
  | "let-source"
  | "salary"
  | "lets"
  | "cash"
  | "cash-reduction"
  | "pension"
  | "tax"
  | "expense";

export type SpendChannel = "bank" | "cash";

export type SankeyLine = {
  id: string;
  owner: PersonId | "household";
  kind: LineKind;
  label: string;
  amount: number;
  period: "annual" | "monthly";
  channel?: SpendChannel;
  updatedAt: string;
};

export type SankeyBag = {
  version: 1;
  schema?: number;
  updatedAt: string;
  lines: SankeyLine[];
  deletedIds?: Record<string, string>;
};

export type SankeyView = {
  id: string;
  name: string;
  updatedAt: string;
  lines: SankeyLine[];
  deletedIds?: Record<string, string>;
};

export type SankeyViewsStore = {
  version: 1;
  schema: number;
  updatedAt: string;
  views: SankeyView[];
};

export type SankeyUiState = {
  activeViewId: string;
};

export type PersonSummary = {
  id: PersonId;
  name: string;
  salaryAnnual: number;
  letsAnnual: number;
  pensionAnnual: number;
  taxAnnual: number;
  taxableAnnual: number;
  takeHomeAnnual: number;
  monthlyNet: number;
};

export type PotSummary = {
  inflowMonthly: number;
  expenseMonthly: number;
  leftoverMonthly: number;
};

export type SankeySummary = {
  persons: Record<PersonId, PersonSummary>;
  cashAnnual: number;
  cashReductionAnnual: number;
  cashNetAnnual: number;
  cashMonthly: number;
  letsListed: number;
  letsAllocated: number;
  letsUnlisted: number;
  letsUnalloc: number;
  joint: PotSummary;
  cash: PotSummary;
  householdLeftover: number;
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function newLineId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `sk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newViewId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `skv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function viewToBag(view: SankeyView): SankeyBag {
  return {
    version: 1,
    schema: SANKEY_SCHEMA,
    updatedAt: view.updatedAt,
    lines: view.lines,
    deletedIds: view.deletedIds,
  };
}

export function bagToView(bag: SankeyBag, view: SankeyView): SankeyView {
  return {
    ...view,
    updatedAt: nowIso(),
    lines: bag.lines,
    deletedIds: bag.deletedIds,
  };
}

export function clampAmount(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, n);
}

export function parseAmount(raw: string): number | null {
  const t = raw.trim().replace(/£/g, "").replace(/,/g, "");
  if (!t || t === "-" || t === "." || t === "-.") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function formatEditAmount(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return String(Math.round(n * 100) / 100);
}

export function emptySankeyBag(): SankeyBag {
  return { version: 1, schema: SANKEY_SCHEMA, updatedAt: nowIso(), lines: [] };
}

export function isRemovable(line: SankeyLine): boolean {
  return line.kind === "expense" || line.kind === "let-source";
}

export function monthlyOf(line: SankeyLine): number {
  const n = clampAmount(line.amount);
  return line.period === "annual" ? n / 12 : n;
}

export function expenseChannel(line: SankeyLine): SpendChannel {
  if (line.channel === "bank" || line.channel === "cash") return line.channel;
  return line.owner === "sam" ? "cash" : "bank";
}

function amountOf(
  lines: SankeyLine[],
  kind: LineKind,
  owner: SankeyLine["owner"],
): number {
  return lines
    .filter((l) => l.kind === kind && l.owner === owner)
    .reduce((s, l) => s + clampAmount(l.amount), 0);
}

function personEmployment(lines: SankeyLine[], id: PersonId): PersonSummary {
  const salaryAnnual = amountOf(lines, "salary", id);
  const letsAnnual = amountOf(lines, "lets", id);
  const pensionRaw = amountOf(lines, "pension", id);
  const taxRaw = amountOf(lines, "tax", id);
  const inflow = salaryAnnual + letsAnnual;
  const pensionAnnual = Math.min(pensionRaw, inflow);
  const taxableAnnual = inflow - pensionAnnual;
  const taxAnnual = Math.min(taxRaw, taxableAnnual);
  const takeHomeAnnual = taxableAnnual - taxAnnual;
  return {
    id,
    name: PERSON_NAME[id],
    salaryAnnual,
    letsAnnual,
    pensionAnnual,
    taxAnnual,
    taxableAnnual,
    takeHomeAnnual,
    monthlyNet: takeHomeAnnual / 12,
  };
}

export function summarise(bag: SankeyBag): SankeySummary {
  const lines = bag.lines;
  const persons = {
    alex: personEmployment(lines, "alex"),
    sam: personEmployment(lines, "sam"),
  };
  const cashAnnual = PERSONS.reduce((s, id) => s + amountOf(lines, "cash", id), 0);
  const cashCutRaw = PERSONS.reduce(
    (s, id) => s + amountOf(lines, "cash-reduction", id),
    0,
  );
  const cashReductionAnnual = Math.min(cashCutRaw, cashAnnual);
  const cashNetAnnual = cashAnnual - cashReductionAnnual;
  const cashMonthly = cashNetAnnual / 12;
  const bankExpense = lines
    .filter((l) => l.kind === "expense" && expenseChannel(l) === "bank")
    .reduce((s, l) => s + monthlyOf(l), 0);
  const cashExpense = lines
    .filter((l) => l.kind === "expense" && expenseChannel(l) === "cash")
    .reduce((s, l) => s + monthlyOf(l), 0);
  const jointIn = persons.alex.monthlyNet + persons.sam.monthlyNet;
  const joint: PotSummary = {
    inflowMonthly: jointIn,
    expenseMonthly: bankExpense,
    leftoverMonthly: jointIn - bankExpense,
  };
  const cash: PotSummary = {
    inflowMonthly: cashMonthly,
    expenseMonthly: cashExpense,
    leftoverMonthly: cashMonthly - cashExpense,
  };
  const letsListed = amountOf(lines, "let-source", "household");
  const letsAllocated = persons.alex.letsAnnual + persons.sam.letsAnnual;
  return {
    persons,
    cashAnnual,
    cashReductionAnnual,
    cashNetAnnual,
    cashMonthly,
    letsListed,
    letsAllocated,
    letsUnlisted: Math.max(0, letsAllocated - letsListed),
    letsUnalloc: Math.max(0, letsListed - letsAllocated),
    joint,
    cash,
    householdLeftover: joint.leftoverMonthly + cash.leftoverMonthly,
  };
}

function stampBag(bag: SankeyBag, lines: SankeyLine[]): SankeyBag {
  return {
    version: 1,
    schema: bag.schema ?? SANKEY_SCHEMA,
    updatedAt: nowIso(),
    deletedIds: bag.deletedIds,
    lines,
  };
}

export function updateLine(
  bag: SankeyBag,
  id: string,
  patch: Partial<Pick<SankeyLine, "label" | "amount">>,
): SankeyBag {
  const stamp = nowIso();
  return stampBag(
    bag,
    bag.lines.map((l) =>
      l.id === id
        ? {
            ...l,
            ...patch,
            amount: patch.amount != null ? clampAmount(patch.amount) : l.amount,
            label: patch.label != null ? patch.label : l.label,
            updatedAt: stamp,
          }
        : l,
    ),
  );
}

export function addLine(bag: SankeyBag, row: SankeyLine): SankeyBag {
  const stamp = nowIso();
  const deletedIds = { ...(bag.deletedIds ?? {}) };
  delete deletedIds[row.id];
  return {
    ...stampBag(bag, [...bag.lines, { ...row, updatedAt: stamp }]),
    deletedIds,
  };
}

export function removeLine(bag: SankeyBag, id: string): SankeyBag {
  return stampBag(
    bag,
    bag.lines.filter((l) => l.id !== id),
  );
}
