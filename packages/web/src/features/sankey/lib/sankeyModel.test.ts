import { describe, expect, it } from "vitest";
import { buildFlows } from "@/features/sankey/lib/sankeyGraph";
import { layoutSankey } from "@/features/sankey/lib/sankeyLayout";
import {
  parseAmount,
  summarise,
  updateLine,
} from "@/features/sankey/lib/sankeyModel";
import {
  demoSankeyBag,
  householdSankeyBag,
  migrateSankeyBag,
} from "@/features/sankey/lib/sankeySeed";

const THRU = new Set([
  "person-alex",
  "person-sam",
  "cash-in",
  "taxable-alex",
  "taxable-sam",
  "cash-avail",
  "net-alex",
  "net-sam",
  "cash-net",
  "joint",
  "cash-pot",
]);

function balanced(id: string) {
  const { nodes, links } = buildFlows(householdSankeyBag());
  const node = nodes.find((n) => n.id === id);
  expect(node).toBeTruthy();
  const inn = links.filter((l) => l.targetId === id).reduce((s, l) => s + l.value, 0);
  const out = links.filter((l) => l.sourceId === id).reduce((s, l) => s + l.value, 0);
  expect(inn).toBeCloseTo(node!.value, 5);
  expect(out).toBeCloseTo(node!.value, 5);
}

describe("sankey leftover model", () => {
  it("keeps cash as written income, reduced as on the sheet, and untaxed", () => {
    const sum = summarise(householdSankeyBag());
    expect(sum.cashAnnual).toBe(36_000);
    expect(sum.cashReductionAnnual).toBe(6_000);
    expect(sum.cashNetAnnual).toBe(30_000);
    expect(sum.cashMonthly).toBeCloseTo(30_000 / 12, 6);
    expect(sum.persons.sam.takeHomeAnnual).toBeCloseTo(44_700, 6);
    expect(sum.persons.sam.monthlyNet).toBeCloseTo(44_700 / 12, 6);
    expect(sum.cash.leftoverMonthly).toBeCloseTo(sum.cashMonthly - sum.cash.expenseMonthly, 6);
    expect(sum.cash.leftoverMonthly).toBeCloseTo(420, 2);
  });

  it("joins both salary nets, then subtracts bank spend", () => {
    const sum = summarise(householdSankeyBag());
    expect(sum.persons.alex.monthlyNet).toBeCloseTo(48_000 / 12, 6);
    expect(sum.joint.inflowMonthly).toBeCloseTo((48_000 + 44_700) / 12, 6);
    expect(sum.joint.expenseMonthly).toBeCloseTo(2_525, 6);
    expect(sum.joint.leftoverMonthly).toBeCloseTo((48_000 + 44_700) / 12 - 2_525, 4);
    expect(sum.householdLeftover).toBeCloseTo(
      sum.joint.leftoverMonthly + sum.cash.leftoverMonthly,
      6,
    );
  });

  it("treats listed lets short of the split as unlisted", () => {
    const sum = summarise(householdSankeyBag());
    expect(sum.letsListed).toBe(24_000);
    expect(sum.letsAllocated).toBe(25_200);
    expect(sum.letsUnlisted).toBeCloseTo(1_200, 6);
    expect(sum.letsUnalloc).toBe(0);
  });

  it("keeps through-nodes in balance", () => {
    for (const id of THRU) balanced(id);
  });

  it("does not send cash through tax", () => {
    const { links } = buildFlows(householdSankeyBag());
    expect(links.some((l) => l.sourceId === "src-cash" && l.targetId.startsWith("person-"))).toBe(
      false,
    );
    expect(links.some((l) => l.sourceId.startsWith("cash") && l.targetId.includes("tax"))).toBe(
      false,
    );
    expect(links.some((l) => l.sourceId === "cash-pot" && l.targetId.startsWith("exp-alex"))).toBe(
      false,
    );
    expect(links.some((l) => l.sourceId === "joint" && l.targetId.startsWith("exp-sam"))).toBe(
      false,
    );
  });

  it("sits lets between the two salaries and splits them top and bottom", () => {
    const laid = layoutSankey(buildFlows(householdSankeyBag()), 1400);
    const col0 = laid.nodes.filter((n) => n.column === 0);
    const alexSal = col0.find((n) => n.id === "src-alex-salary");
    const samSal = col0.find((n) => n.id === "src-sam-salary");
    const lets = col0.filter((n) => n.kind === "lets" || n.kind === "unlisted");
    expect(alexSal && samSal && lets.length >= 3).toBe(true);
    expect(lets.every((n) => n.y > alexSal!.y && n.y < samSal!.y)).toBe(true);
    const poetAlex = laid.links.find((l) => l.id === "let-flat-a>person-alex");
    const poetSam = laid.links.find((l) => l.id === "let-flat-a>person-sam");
    expect(poetAlex && poetSam).toBeTruthy();
    expect(poetAlex!.sy0).toBeLessThan(poetSam!.sy0);
    expect(poetAlex!.ty0).toBeLessThan(poetSam!.ty0);
  });

  it("layouts many stages without NaN and keeps a loan ribbon after an edit", () => {
    const bag = householdSankeyBag();
    const first = layoutSankey(buildFlows(bag), 1400);
    expect(first.ok).toBe(true);
    expect(first.lastCol).toBeGreaterThanOrEqual(5);
    expect(first.headers.length).toBeGreaterThanOrEqual(6);
    expect(first.links.length).toBeGreaterThan(20);
    expect(first.nodes.every((n) => Number.isFinite(n.h) && n.h > 0)).toBe(true);
    const loan = first.links.find((l) => l.id === "joint>exp-alex-loan");
    expect(loan?.value).toBeCloseTo(500, 6);

    const edited = updateLine(bag, "exp-alex-loan", { amount: 1_500 });
    const next = layoutSankey(buildFlows(edited), 1400);
    expect(next.ok).toBe(true);
    const loan2 = next.links.find((l) => l.id === "joint>exp-alex-loan");
    expect(loan2?.value).toBeCloseTo(1_500, 6);
    expect(loan2!.sy1 - loan2!.sy0).toBeGreaterThan(loan!.sy1 - loan!.sy0);
    expect(summarise(edited).joint.leftoverMonthly).toBeCloseTo(
      summarise(bag).joint.leftoverMonthly - 1_000,
      6,
    );
  });

  it("upgrades the old cash plug once", () => {
    const stale = householdSankeyBag();
    const plugged = {
      ...stale,
      schema: 1,
      lines: stale.lines
        .filter((l) => l.id !== "ded-sam-cash")
        .map((l) => (l.id === "inc-sam-cash" ? { ...l, amount: 20_000 } : l)),
    };
    const next = migrateSankeyBag(plugged);
    expect(next.schema).toBe(2);
    expect(next.lines.find((l) => l.id === "inc-sam-cash")?.amount).toBe(36_000);
    expect(next.lines.some((l) => l.id === "ded-sam-cash")).toBe(true);
    expect(migrateSankeyBag(next).lines.find((l) => l.id === "inc-sam-cash")?.amount).toBe(
      36_000,
    );

    const custom = {
      ...stale,
      schema: 1,
      lines: stale.lines
        .filter((l) => l.id !== "ded-sam-cash")
        .map((l) => (l.id === "inc-sam-cash" ? { ...l, amount: 40_000 } : l)),
    };
    const kept = migrateSankeyBag(custom);
    expect(kept.lines.find((l) => l.id === "inc-sam-cash")?.amount).toBe(40_000);
    expect(kept.lines.find((l) => l.id === "ded-sam-cash")?.amount).toBe(0);
  });

  it("keeps demo totals apart from the live seed", () => {
    const live = summarise(householdSankeyBag());
    const demo = summarise(demoSankeyBag());
    expect(demo.persons.alex.salaryAnnual).not.toBe(live.persons.alex.salaryAnnual);
    expect(demo.householdLeftover).not.toBeCloseTo(live.householdLeftover, 2);
  });

  it("parses edited amounts", () => {
    expect(parseAmount("1,250.50")).toBe(1250.5);
    expect(parseAmount("£100")).toBe(100);
    expect(parseAmount("nope")).toBeNull();
  });
});

describe("sankey views", () => {
  it("wraps a legacy bag as the Household view", async () => {
    const { bagFromLegacy } = await import("@/features/sankey/lib/sankeyStore");
    const legacy = householdSankeyBag();
    const store = bagFromLegacy(legacy);
    expect(store.schema).toBe(3);
    expect(store.views).toHaveLength(1);
    expect(store.views[0]!.name).toBe("Household");
    expect(store.views[0]!.lines.length).toBe(legacy.lines.length);
  });
});
