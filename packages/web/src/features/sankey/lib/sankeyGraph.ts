import {
  PERSON_NAME,
  PERSONS,
  expenseChannel,
  monthlyOf,
  summarise,
  type PersonId,
  type SankeyBag,
  type SpendChannel,
} from "@/features/sankey/lib/sankeyModel";

export type FlowKind =
  | "salary"
  | "lets"
  | "cash"
  | "person"
  | "taxable"
  | "net"
  | "joint"
  | "pot"
  | "deduction"
  | "expense"
  | "leftover"
  | "shortfall"
  | "unlisted"
  | "unalloc";

export type FlowNode = {
  id: string;
  label: string;
  column: number;
  value: number;
  kind: FlowKind;
  person?: PersonId | "joint";
};

export type FlowLink = {
  id: string;
  sourceId: string;
  targetId: string;
  value: number;
  fromLabel: string;
  toLabel: string;
};

export type FlowGraph = {
  nodes: FlowNode[];
  links: FlowLink[];
};

export const COLUMN_LABELS = [
  "Income",
  "Salary + lets",
  "Taxable",
  "Net",
  "Joint / cash",
  "Spend",
];

const EPS = 1e-6;

function pos(n: number): boolean {
  return Number.isFinite(n) && n > EPS;
}

function addNode(nodes: FlowNode[], node: FlowNode): void {
  if (pos(node.value)) nodes.push(node);
}

function addLink(
  links: FlowLink[],
  sourceId: string,
  targetId: string,
  value: number,
  fromLabel: string,
  toLabel: string,
): void {
  if (!pos(value)) return;
  links.push({
    id: `${sourceId}>${targetId}`,
    sourceId,
    targetId,
    value,
    fromLabel,
    toLabel,
  });
}

function expensesOf(bag: SankeyBag, channel: SpendChannel) {
  return bag.lines
    .filter((l) => l.kind === "expense" && expenseChannel(l) === channel)
    .slice()
    .sort((a, b) => monthlyOf(b) - monthlyOf(a) || a.label.localeCompare(b.label));
}

/** Monthly flows following the sheet: employment path, cash pot, then spend. */
export function buildFlows(bag: SankeyBag): FlowGraph {
  const sum = summarise(bag);
  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];
  const letSources = bag.lines.filter((l) => l.kind === "let-source");

  const alex = sum.persons.alex;
  const sam = sum.persons.sam;
  addNode(nodes, {
    id: "src-alex-salary",
    label: `${alex.name} salary`,
    column: 0,
    value: alex.salaryAnnual / 12,
    kind: "salary",
    person: "alex",
  });
  if (sum.joint.leftoverMonthly < -EPS) {
    addNode(nodes, {
      id: "src-joint-shortfall",
      label: "Joint shortfall",
      column: 0,
      value: -sum.joint.leftoverMonthly,
      kind: "shortfall",
      person: "joint",
    });
  }
  for (const src of letSources) {
    addNode(nodes, {
      id: src.id,
      label: src.label,
      column: 0,
      value: src.amount / 12,
      kind: "lets",
    });
  }
  if (pos(sum.letsUnlisted)) {
    addNode(nodes, {
      id: "let-unlisted",
      label: "Unlisted lets",
      column: 0,
      value: sum.letsUnlisted / 12,
      kind: "unlisted",
    });
  }
  addNode(nodes, {
    id: "src-sam-salary",
    label: `${sam.name} salary`,
    column: 0,
    value: sam.salaryAnnual / 12,
    kind: "salary",
    person: "sam",
  });
  addNode(nodes, {
    id: "src-cash",
    label: "Cash",
    column: 0,
    value: sum.cashAnnual / 12,
    kind: "cash",
    person: "sam",
  });
  if (sum.cash.leftoverMonthly < -EPS) {
    addNode(nodes, {
      id: "src-cash-shortfall",
      label: "Cash shortfall",
      column: 0,
      value: -sum.cash.leftoverMonthly,
      kind: "shortfall",
      person: "sam",
    });
  }

  for (const id of PERSONS) {
    const p = sum.persons[id];
    const inflow = (p.salaryAnnual + p.letsAnnual) / 12;
    addNode(nodes, {
      id: `person-${id}`,
      label: p.name,
      column: 1,
      value: inflow,
      kind: "person",
      person: id,
    });
  }
  addNode(nodes, {
    id: "cash-in",
    label: "Cash",
    column: 1,
    value: sum.cashAnnual / 12,
    kind: "cash",
    person: "sam",
  });

  for (const id of PERSONS) {
    const p = sum.persons[id];
    addNode(nodes, {
      id: `out-${id}-pension`,
      label: `${p.name} pension`,
      column: 2,
      value: p.pensionAnnual / 12,
      kind: "deduction",
      person: id,
    });
    addNode(nodes, {
      id: `taxable-${id}`,
      label: `${p.name} taxable`,
      column: 2,
      value: p.taxableAnnual / 12,
      kind: "taxable",
      person: id,
    });
  }
  addNode(nodes, {
    id: "out-cash-cut",
    label: "Cash reduction",
    column: 2,
    value: sum.cashReductionAnnual / 12,
    kind: "deduction",
    person: "sam",
  });
  addNode(nodes, {
    id: "cash-avail",
    label: "Cash after reduction",
    column: 2,
    value: sum.cashMonthly,
    kind: "cash",
    person: "sam",
  });

  for (const id of PERSONS) {
    const p = sum.persons[id];
    addNode(nodes, {
      id: `out-${id}-tax`,
      label: `${p.name} tax`,
      column: 3,
      value: p.taxAnnual / 12,
      kind: "deduction",
      person: id,
    });
    addNode(nodes, {
      id: `net-${id}`,
      label: `${p.name} net`,
      column: 3,
      value: p.monthlyNet,
      kind: "net",
      person: id,
    });
  }
  addNode(nodes, {
    id: "cash-net",
    label: "Cash net",
    column: 3,
    value: sum.cashMonthly,
    kind: "cash",
    person: "sam",
  });

  const jointIn =
    sum.joint.inflowMonthly +
    (sum.joint.leftoverMonthly < -EPS ? -sum.joint.leftoverMonthly : 0);
  addNode(nodes, {
    id: "joint",
    label: "Joint account",
    column: 4,
    value: jointIn,
    kind: "joint",
    person: "joint",
  });
  const cashPotIn =
    sum.cashMonthly + (sum.cash.leftoverMonthly < -EPS ? -sum.cash.leftoverMonthly : 0);
  addNode(nodes, {
    id: "cash-pot",
    label: "Cash pot",
    column: 4,
    value: cashPotIn,
    kind: "pot",
    person: "sam",
  });

  for (const exp of expensesOf(bag, "bank")) {
    addNode(nodes, {
      id: exp.id,
      label: exp.label,
      column: 5,
      value: monthlyOf(exp),
      kind: "expense",
      person: "alex",
    });
  }
  if (sum.joint.leftoverMonthly > EPS) {
    addNode(nodes, {
      id: "leftover-joint",
      label: "Joint leftover",
      column: 5,
      value: sum.joint.leftoverMonthly,
      kind: "leftover",
      person: "joint",
    });
  }
  for (const exp of expensesOf(bag, "cash")) {
    addNode(nodes, {
      id: exp.id,
      label: exp.label,
      column: 5,
      value: monthlyOf(exp),
      kind: "expense",
      person: "sam",
    });
  }
  if (sum.cash.leftoverMonthly > EPS) {
    addNode(nodes, {
      id: "leftover-cash",
      label: "Cash leftover",
      column: 5,
      value: sum.cash.leftoverMonthly,
      kind: "leftover",
      person: "sam",
    });
  }
  if (pos(sum.letsUnalloc)) {
    addNode(nodes, {
      id: "sink-unalloc",
      label: "Unallocated lets",
      column: 5,
      value: sum.letsUnalloc / 12,
      kind: "unalloc",
    });
  }

  for (const id of PERSONS) {
    const p = sum.persons[id];
    addLink(links, `src-${id}-salary`, `person-${id}`, p.salaryAnnual / 12, `${p.name} salary`, p.name);
    addLink(links, `person-${id}`, `out-${id}-pension`, p.pensionAnnual / 12, p.name, `${p.name} pension`);
    addLink(links, `person-${id}`, `taxable-${id}`, p.taxableAnnual / 12, p.name, `${p.name} taxable`);
    addLink(links, `taxable-${id}`, `out-${id}-tax`, p.taxAnnual / 12, `${p.name} taxable`, `${p.name} tax`);
    addLink(links, `taxable-${id}`, `net-${id}`, p.monthlyNet, `${p.name} taxable`, `${p.name} net`);
    addLink(links, `net-${id}`, "joint", p.monthlyNet, `${p.name} net`, "Joint account");
  }
  addLink(links, "src-cash", "cash-in", sum.cashAnnual / 12, "Cash", "Cash");
  addLink(links, "cash-in", "out-cash-cut", sum.cashReductionAnnual / 12, "Cash", "Cash reduction");
  addLink(links, "cash-in", "cash-avail", sum.cashMonthly, "Cash", "Cash after reduction");
  addLink(links, "cash-avail", "cash-net", sum.cashMonthly, "Cash after reduction", "Cash net");
  addLink(links, "cash-net", "cash-pot", sum.cashMonthly, "Cash net", "Cash pot");
  if (sum.joint.leftoverMonthly < -EPS) {
    addLink(links, "src-joint-shortfall", "joint", -sum.joint.leftoverMonthly, "Joint shortfall", "Joint account");
  }
  if (sum.cash.leftoverMonthly < -EPS) {
    addLink(links, "src-cash-shortfall", "cash-pot", -sum.cash.leftoverMonthly, "Cash shortfall", "Cash pot");
  }
  for (const exp of expensesOf(bag, "bank")) {
    addLink(links, "joint", exp.id, monthlyOf(exp), "Joint account", exp.label);
  }
  if (sum.joint.leftoverMonthly > EPS) {
    addLink(links, "joint", "leftover-joint", sum.joint.leftoverMonthly, "Joint account", "Joint leftover");
  }
  for (const exp of expensesOf(bag, "cash")) {
    addLink(links, "cash-pot", exp.id, monthlyOf(exp), "Cash pot", exp.label);
  }
  if (sum.cash.leftoverMonthly > EPS) {
    addLink(links, "cash-pot", "leftover-cash", sum.cash.leftoverMonthly, "Cash pot", "Cash leftover");
  }

  const listed = sum.letsListed;
  const allocated = sum.letsAllocated;
  const surplusShare = listed > EPS ? sum.letsUnalloc / listed : 0;
  const toPeople = 1 - surplusShare;
  const alexShare = allocated > EPS ? sum.persons.alex.letsAnnual / allocated : 0;
  const samShare = allocated > EPS ? sum.persons.sam.letsAnnual / allocated : 0;
  const feedLets = (sourceId: string, label: string, annual: number) => {
    const monthly = annual / 12;
    addLink(links, sourceId, "person-alex", monthly * toPeople * alexShare, label, PERSON_NAME.alex);
    addLink(links, sourceId, "person-sam", monthly * toPeople * samShare, label, PERSON_NAME.sam);
    addLink(links, sourceId, "sink-unalloc", monthly * surplusShare, label, "Unallocated lets");
  };
  for (const src of letSources) feedLets(src.id, src.label, src.amount);
  if (pos(sum.letsUnlisted)) feedLets("let-unlisted", "Unlisted lets", sum.letsUnlisted);

  return { nodes, links };
}
