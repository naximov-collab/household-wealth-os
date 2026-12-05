import type { PersonId } from "@/features/sankey/lib/sankeyModel";
import {
  COLUMN_LABELS,
  type FlowGraph,
  type FlowKind,
  type FlowLink,
  type FlowNode,
} from "@/features/sankey/lib/sankeyGraph";

export type LaidNode = FlowNode & {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  fillDeep: string;
};

export type LaidLink = FlowLink & {
  sx: number;
  tx: number;
  sy0: number;
  sy1: number;
  ty0: number;
  ty1: number;
  d: string;
  dSide: string;
  fill: string;
};

export type LaidHeader = {
  label: string;
  x: number;
};

export type LaidSankey = {
  width: number;
  height: number;
  ky: number;
  nodes: LaidNode[];
  links: LaidLink[];
  headers: LaidHeader[];
  lastCol: number;
  ok: boolean;
};

const NODE_W = 16;
const GAP = 5;
const GROUP_GAP = 16;
const PAD = { t: 38, r: 148, b: 20, l: 132 };

const TONE: Record<string, { fill: string; deep: string }> = {
  alex: { fill: "#3d5f78", deep: "#2a4458" },
  sam: { fill: "#0f766e", deep: "#0a524c" },
  lets: { fill: "#b45309", deep: "#7c3a0a" },
  cash: { fill: "#6d5a8d", deep: "#4c3d66" },
  deduction: { fill: "#7b6a5c", deep: "#53463c" },
  leftover: { fill: "#047857", deep: "#065f46" },
  shortfall: { fill: "#dc2626", deep: "#9f1239" },
  unalloc: { fill: "#94a3b8", deep: "#64748b" },
};

function nodeTone(
  kind: FlowKind,
  person?: PersonId | "joint",
): {
  fill: string;
  deep: string;
} {
  if (kind === "lets" || kind === "unlisted") return TONE.lets;
  if (kind === "cash" || kind === "pot") return TONE.cash;
  if (kind === "joint") return { fill: "#1e3a5f", deep: "#152a45" };
  if (kind === "deduction") return TONE.deduction;
  if (kind === "leftover") return TONE.leftover;
  if (kind === "shortfall") return TONE.shortfall;
  if (kind === "unalloc") return TONE.unalloc;
  if (person === "sam") return TONE.sam;
  if (person === "joint") return { fill: "#1e3a5f", deep: "#152a45" };
  return TONE.alex;
}

function ribbonPath(
  sx: number,
  sy0: number,
  sy1: number,
  tx: number,
  ty0: number,
  ty1: number,
): string {
  const mx = (sx + tx) / 2;
  return [
    `M${sx.toFixed(2)},${sy0.toFixed(2)}`,
    `C${mx.toFixed(2)},${sy0.toFixed(2)} ${mx.toFixed(2)},${ty0.toFixed(2)} ${tx.toFixed(2)},${ty0.toFixed(2)}`,
    `L${tx.toFixed(2)},${ty1.toFixed(2)}`,
    `C${mx.toFixed(2)},${ty1.toFixed(2)} ${mx.toFixed(2)},${sy1.toFixed(2)} ${sx.toFixed(2)},${sy1.toFixed(2)}`,
    "Z",
  ].join("");
}

function ribbonSide(
  sx: number,
  sy1: number,
  tx: number,
  ty1: number,
  ox = 2.4,
  oy = 3.6,
): string {
  return [
    `M${sx.toFixed(2)},${sy1.toFixed(2)}`,
    `L${(sx + ox).toFixed(2)},${(sy1 + oy).toFixed(2)}`,
    `L${(tx + ox).toFixed(2)},${(ty1 + oy).toFixed(2)}`,
    `L${tx.toFixed(2)},${ty1.toFixed(2)}`,
    "Z",
  ].join("");
}

function finite(n: number): boolean {
  return Number.isFinite(n);
}

function colNodes(nodes: FlowNode[], col: number): FlowNode[] {
  return nodes.filter((n) => n.column === col);
}

function isLetBand(n: FlowNode): boolean {
  return n.kind === "lets" || n.kind === "unlisted";
}

function groupBreak(a: FlowNode, b: FlowNode): boolean {
  if (a.kind === "leftover" || b.kind === "leftover") return a.kind !== b.kind;
  if (isLetBand(a) !== isLetBand(b)) return true;
  return Boolean(a.person && b.person && a.person !== b.person);
}

function stackExtra(nodes: FlowNode[]): number {
  let extra = 0;
  for (let i = 1; i < nodes.length; i++) {
    extra += GAP;
    if (groupBreak(nodes[i - 1]!, nodes[i]!)) extra += GROUP_GAP;
  }
  return extra;
}

function placeColumn(
  raw: FlowNode[],
  x: number,
  ky: number,
  originY: number,
): LaidNode[] {
  let y = originY;
  const out: LaidNode[] = [];
  for (let i = 0; i < raw.length; i++) {
    const n = raw[i]!;
    if (i > 0) {
      y += GAP;
      if (groupBreak(raw[i - 1]!, n)) y += GROUP_GAP;
    }
    const tone = nodeTone(n.kind, n.person);
    const h = n.value * ky;
    out.push({
      ...n,
      x,
      y,
      w: NODE_W,
      h,
      fill: tone.fill,
      fillDeep: tone.deep,
    });
    y += h;
  }
  return out;
}

function attachLinks(
  nodes: LaidNode[],
  rawLinks: FlowLink[],
  ky: number,
): LaidLink[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sorted = [...rawLinks].filter((l) => {
    const s = byId.get(l.sourceId);
    const t = byId.get(l.targetId);
    return s && t && l.value > 0 && finite(l.value);
  });
  sorted.sort((a, b) => {
    const as = byId.get(a.sourceId)!;
    const bs = byId.get(b.sourceId)!;
    if (as.y !== bs.y) return as.y - bs.y;
    return byId.get(a.targetId)!.y - byId.get(b.targetId)!.y;
  });

  const bySource = new Map<string, FlowLink[]>();
  const byTarget = new Map<string, FlowLink[]>();
  for (const l of sorted) {
    const so = bySource.get(l.sourceId) ?? [];
    so.push(l);
    bySource.set(l.sourceId, so);
    const ti = byTarget.get(l.targetId) ?? [];
    ti.push(l);
    byTarget.set(l.targetId, ti);
  }
  for (const list of bySource.values()) {
    list.sort((a, b) => byId.get(a.targetId)!.y - byId.get(b.targetId)!.y);
  }
  for (const list of byTarget.values()) {
    list.sort((a, b) => byId.get(a.sourceId)!.y - byId.get(b.sourceId)!.y);
  }

  const ports = new Map<string, { sy0: number; sy1: number; ty0: number; ty1: number }>();
  for (const [id, list] of bySource) {
    const src = byId.get(id)!;
    let y = src.y;
    for (const l of list) {
      const h = l.value * ky;
      const cur = ports.get(l.id) ?? { sy0: 0, sy1: 0, ty0: 0, ty1: 0 };
      cur.sy0 = y;
      cur.sy1 = y + h;
      ports.set(l.id, cur);
      y += h;
    }
  }
  for (const [id, list] of byTarget) {
    const tgt = byId.get(id)!;
    let y = tgt.y;
    for (const l of list) {
      const h = l.value * ky;
      const cur = ports.get(l.id) ?? { sy0: 0, sy1: 0, ty0: 0, ty1: 0 };
      cur.ty0 = y;
      cur.ty1 = y + h;
      ports.set(l.id, cur);
      y += h;
    }
  }

  const laid: LaidLink[] = [];
  for (const l of sorted) {
    const src = byId.get(l.sourceId)!;
    const tgt = byId.get(l.targetId)!;
    const p = ports.get(l.id);
    if (!p) continue;
    const sx = src.x + src.w;
    const tx = tgt.x;
    if (![sx, tx, p.sy0, p.sy1, p.ty0, p.ty1].every(finite)) continue;
    const srcTone = nodeTone(src.kind, src.person);
    laid.push({
      ...l,
      sx,
      tx,
      ...p,
      d: ribbonPath(sx, p.sy0, p.sy1, tx, p.ty0, p.ty1),
      dSide: ribbonSide(sx, p.sy1, tx, p.ty1),
      fill: srcTone.fill,
    });
  }
  return laid;
}

export function layoutSankey(
  graph: FlowGraph,
  width: number,
  minInner = 720,
): LaidSankey {
  const w = Math.max(880, width);
  const colIds = [...new Set(graph.nodes.map((n) => n.column))].sort((a, b) => a - b);
  const cols = colIds.map((c) => colNodes(graph.nodes, c));
  const lastCol = colIds[colIds.length - 1] ?? 0;
  const maxVal = Math.max(
    0,
    ...cols.map((c) => c.reduce((s, n) => s + n.value, 0)),
  );
  const maxGaps = Math.max(0, ...cols.map(stackExtra));
  const ky = maxVal > 0 ? Math.max(0.016, (minInner - maxGaps) / maxVal) : 0;
  const stackH = maxVal * ky + maxGaps;
  const height = PAD.t + PAD.b + stackH;
  const nCol = Math.max(1, cols.length);
  const innerW = w - PAD.l - PAD.r - NODE_W * nCol;
  const colGap = nCol > 1 ? innerW / (nCol - 1) : 0;
  const xs = colIds.map((_, i) => PAD.l + i * (NODE_W + colGap));
  const headers: LaidHeader[] = colIds.map((c, i) => ({
    label: COLUMN_LABELS[c] ?? "",
    x: (xs[i] ?? 0) + NODE_W / 2,
  }));

  const nodes: LaidNode[] = [];
  for (let i = 0; i < cols.length; i++) {
    const list = cols[i]!;
    const h = list.reduce((s, n) => s + n.value, 0) * ky + stackExtra(list);
    const origin = PAD.t + Math.max(0, (stackH - h) / 2);
    nodes.push(...placeColumn(list, xs[i]!, ky, origin));
  }

  const links = attachLinks(nodes, graph.links, ky);
  const ok =
    nodes.length > 0 &&
    links.length > 0 &&
    nodes.every((n) => finite(n.x) && finite(n.y) && finite(n.h) && n.h >= 0) &&
    links.every(
      (l) =>
        finite(l.value) &&
        finite(l.sy0) &&
        finite(l.ty0) &&
        !l.d.includes("NaN"),
    );

  return { width: w, height, ky, nodes, links, headers, lastCol, ok };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Interpolate node boxes, then rebuild ribbons so paths stay aligned. */
export function lerpLayout(
  from: LaidSankey,
  to: LaidSankey,
  t: number,
): LaidSankey {
  const e = easeOutCubic(Math.min(1, Math.max(0, t)));
  const fromN = new Map(from.nodes.map((n) => [n.id, n]));
  const nodes = to.nodes.map((n) => {
    const f = fromN.get(n.id);
    if (!f) return { ...n, h: n.h * e };
    return {
      ...n,
      x: lerp(f.x, n.x, e),
      y: lerp(f.y, n.y, e),
      w: lerp(f.w, n.w, e),
      h: lerp(f.h, n.h, e),
    };
  });
  const raw: FlowLink[] = to.links.map((l) => ({
    id: l.id,
    sourceId: l.sourceId,
    targetId: l.targetId,
    value: (() => {
      const prev = from.links.find((x) => x.id === l.id);
      return prev ? lerp(prev.value, l.value, e) : l.value * e;
    })(),
    fromLabel: l.fromLabel,
    toLabel: l.toLabel,
  }));
  const ky = lerp(from.ky, to.ky, e);
  return {
    width: to.width,
    height: lerp(from.height, to.height, e),
    ky,
    nodes,
    links: attachLinks(nodes, raw, ky),
    headers: to.headers,
    lastCol: to.lastCol,
    ok: to.ok,
  };
}
