/** Day-cell heat — one wash from the day's net magnitude. */

import type { CSSProperties } from "react";
import {
  historicDailyCashflow,
  plannedEventsForMonth,
  stripFlexLeftToPay,
  type BankTransaction,
  type CashflowItem,
} from "@investment-tracker/core";
import type { CalendarDayCell } from "@/features/cashflow/lib/calendarModel";

export type DayHeat = {
  inflow: number;
  outflow: number;
  net: number;
  /** 0–1 wash strength from |net| vs month domain (continuous). */
  t: number;
  /** -1..1 signed net / domain — mixed-day hue. */
  signed: number;
  kind: "empty" | "in" | "out" | "mixed";
};

type DayFlow = { inflow: number; outflow: number };

export function cellNet(flow: DayFlow): number {
  return flow.inflow - flow.outflow;
}

/** Clear mint / emerald — not sage-grey sludge. */
const INK_IN = "42, 164, 122";
/** Quiet amber for mixed / near-zero net. */
const INK_AMBER = "196, 138, 58";
/** Clear rose / coral — not brown-dust. */
const INK_OUT = "226, 84, 98";

/** Soft top gloss; a theme token so dark mode can drop it (white gloss washed out the text). */
const SHEEN =
  "linear-gradient(180deg, var(--cf-heat-sheen-top, rgba(255,255,255,0.42)), var(--cf-heat-sheen-bottom, rgba(255,255,255,0.06)))";

export function cellFlows(cell: CalendarDayCell): DayFlow {
  if (cell.historic) {
    return { inflow: cell.historic.income, outflow: cell.historic.spend };
  }
  let inflow = 0;
  let outflow = 0;
  for (const ev of cell.events) {
    if (ev.amount > 0) inflow += ev.amount;
    else outflow += -ev.amount;
  }
  return { inflow, outflow };
}

export function dayTipNames(cell: CalendarDayCell, limit = 3): string[] {
  const names = [
    ...(cell.historic?.notable ?? []).map((n) => n.description),
    ...cell.events.map((e) => e.label),
  ]
    .filter(Boolean)
    .map(stripFlexLeftToPay);
  return names.slice(0, limit);
}

/**
 * Month domain for |net|: largest absolute net in the set.
 * One big day reaches full strength; smaller days fall continuously below.
 */
function netDomain(flows: DayFlow[]): number {
  let max = 0;
  for (const f of flows) {
    const a = Math.abs(cellNet(f));
    if (a > max) max = a;
  }
  return Math.max(max, 1);
}

/**
 * Continuous strength from |net| / domain.
 * Square-root keeps small nets visible as a whisper and spreads mid vs large
 * into many perceptible steps (not 2–3 buckets).
 */
function netIntensity(absNet: number, domain: number): number {
  if (absNet <= 0 || domain <= 0) return 0;
  return Math.sqrt(Math.min(1, absNet / domain));
}

function grade(flow: DayFlow, domain: number): DayHeat {
  const net = cellNet(flow);
  const abs = Math.abs(net);
  const t = netIntensity(abs, domain);
  const signed = Math.max(-1, Math.min(1, net / domain));
  let kind: DayHeat["kind"] = "empty";
  if (flow.inflow > 0 && flow.outflow > 0) kind = "mixed";
  else if (flow.inflow > 0) kind = "in";
  else if (flow.outflow > 0) kind = "out";
  return { ...flow, net, t, signed, kind };
}

function heatFromFlows(flows: DayFlow[]): DayHeat[] {
  const domain = netDomain(flows);
  return flows.map((f) => grade(f, domain));
}

export function heatForCells(cells: CalendarDayCell[]): Map<string, DayHeat> {
  const dated = cells.filter((c) => c.date && c.day != null);
  const heats = heatFromFlows(dated.map(cellFlows));
  const map = new Map<string, DayHeat>();
  dated.forEach((c, i) => {
    if (c.date) map.set(c.date, heats[i]);
  });
  return map;
}

/** Compact year index from in-memory txns — does not mount the ledger. */
export function yearDayHeat(
  txns: BankTransaction[],
  items: CashflowItem[],
  year: string,
  /** Newest statement row (YYYY-MM-DD): plans due after it stay on the grid. */
  statementCut?: string | null,
): Map<string, DayHeat> {
  const map = new Map<string, DayHeat>();
  if (!/^\d{4}$/.test(year)) return map;
  const yearTxns = txns.filter((t) => t.date.startsWith(year));
  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${String(m).padStart(2, "0")}`;
    const flows = new Map<string, DayFlow>();
    for (const row of historicDailyCashflow(yearTxns, ym, { dedupeMonzo: false })) {
      flows.set(row.date, { inflow: row.income, outflow: row.spend });
    }
    const monthCovered = [...flows.values()].some(
      (f) => f.inflow > 0 || f.outflow > 0,
    );
    for (const ev of plannedEventsForMonth(
      items,
      ym,
      monthCovered ? new Set([ym]) : undefined,
      statementCut,
    )) {
      const date = `${ym}-${String(ev.day).padStart(2, "0")}`;
      const cur = flows.get(date) ?? { inflow: 0, outflow: 0 };
      if (ev.amount > 0) cur.inflow += ev.amount;
      else cur.outflow += -ev.amount;
      flows.set(date, cur);
    }
    const keys = [...flows.keys()].sort();
    const heats = heatFromFlows(keys.map((k) => flows.get(k)!));
    keys.forEach((k, i) => map.set(k, heats[i]));
  }
  return map;
}

/** Opacity span wide enough for ~6–8 visible steps without neon. */
function wash(rgb: string, t: number): string {
  const u = Math.max(0, Math.min(1, t));
  return `rgba(${rgb}, ${(0.05 + u * 0.66).toFixed(3)})`;
}

function mixRgb(a: string, b: string, t: number): string {
  const pa = a.split(",").map(Number);
  const pb = b.split(",").map(Number);
  const u = Math.max(0, Math.min(1, t));
  return pa
    .map((v, i) => Math.round(v + ((pb[i] ?? v) - v) * u))
    .join(", ");
}

/** Green → amber → rose from signed net (mixed days only). */
function netWashRgb(signed: number): string {
  const s = Math.max(-1, Math.min(1, signed));
  if (s >= 0) return mixRgb(INK_AMBER, INK_IN, s);
  return mixRgb(INK_AMBER, INK_OUT, -s);
}

export function heatStyle(h: DayHeat | undefined): CSSProperties | undefined {
  if (!h || h.kind === "empty") return undefined;
  if (h.kind === "in") return { background: `${SHEEN}, ${wash(INK_IN, h.t)}` };
  if (h.kind === "out") return { background: `${SHEEN}, ${wash(INK_OUT, h.t)}` };
  return {
    background: `${SHEEN}, ${wash(netWashRgb(h.signed), Math.max(h.t, 0.12))}`,
  };
}
