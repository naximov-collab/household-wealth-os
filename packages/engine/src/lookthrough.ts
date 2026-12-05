/**
 * Trust / ETF look-through — expand a parent holding into underlying weights.
 * Pure maths over a curated factsheet snapshot. Educational, not live holdings.
 */

export type LookthroughLine = {
  /** Yahoo-style ticker when known (e.g. NVDA), else a short code. */
  underlying: string;
  name: string;
  /** Fraction of the parent (0–1). Lines need not sum to 1 (cash / other). */
  weight: number;
  /** Optional theme tag for coverage maps. */
  theme?: string;
};

export type LookthroughFund = {
  /** Canonical parent ticker, e.g. SMT.L */
  parentTicker: string;
  /** Display / HL name aliases that should resolve to this fund. */
  parentNames: string[];
  /** Factsheet (or snapshot) date YYYY-MM-DD. */
  asOf: string;
  /** One-line provenance for the UI. */
  sourceNote: string;
  lines: LookthroughLine[];
};

export type LookthroughSlice = {
  underlying: string;
  name: string;
  weightInParent: number;
  valueGbp: number;
  theme?: string;
};

export type IssuerExposureRow = {
  issuer: string;
  directGbp: number;
  lookthroughGbp: number;
  totalGbp: number;
  /** lookthrough / total when total > 0. */
  lookthroughShare: number;
};

function norm(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, " ");
}

/** Match a held ticker or HL stock name to a curated look-through fund. */
export function findLookthroughFund(
  funds: LookthroughFund[],
  parentTicker: string,
  parentName?: string,
): LookthroughFund | null {
  const t = norm(parentTicker);
  const n = parentName ? norm(parentName) : "";
  for (const f of funds) {
    if (norm(f.parentTicker) === t) return f;
    if (n && f.parentNames.some((alias) => norm(alias) === n)) return f;
  }
  // Allow bare SMT / EWI without .L
  const bare = t.replace(/\.(L|LONDON)$/i, "");
  for (const f of funds) {
    const ft = norm(f.parentTicker).replace(/\.(L|LONDON)$/i, "");
    if (ft === bare) return f;
  }
  return null;
}

/** Expand one parent market value through a fund's top lines. */
export function expandLookthrough(
  parentValueGbp: number,
  fund: LookthroughFund,
): LookthroughSlice[] {
  if (!(parentValueGbp > 0) || fund.lines.length === 0) return [];
  return fund.lines
    .filter((l) => l.weight > 0)
    .map((l) => ({
      underlying: l.underlying,
      name: l.name,
      weightInParent: l.weight,
      valueGbp: parentValueGbp * l.weight,
      theme: l.theme,
    }))
    .sort((a, b) => b.valueGbp - a.valueGbp || a.underlying.localeCompare(b.underlying));
}

/**
 * Merge direct book weights with look-through additions.
 * `issuer` is typically the underlying ticker (NVDA) or a display key.
 */
export function mergeIssuerExposures(
  direct: Array<{ issuer: string; valueGbp: number }>,
  lookthrough: Array<{ issuer: string; valueGbp: number }>,
): IssuerExposureRow[] {
  const map = new Map<
    string,
    { directGbp: number; lookthroughGbp: number }
  >();
  for (const d of direct) {
    if (!(d.valueGbp > 0)) continue;
    const key = norm(d.issuer);
    const row = map.get(key) ?? { directGbp: 0, lookthroughGbp: 0 };
    row.directGbp += d.valueGbp;
    map.set(key, row);
  }
  for (const l of lookthrough) {
    if (!(l.valueGbp > 0)) continue;
    const key = norm(l.issuer);
    const row = map.get(key) ?? { directGbp: 0, lookthroughGbp: 0 };
    row.lookthroughGbp += l.valueGbp;
    map.set(key, row);
  }
  const out: IssuerExposureRow[] = [];
  for (const [issuer, row] of map) {
    const totalGbp = row.directGbp + row.lookthroughGbp;
    out.push({
      issuer,
      directGbp: row.directGbp,
      lookthroughGbp: row.lookthroughGbp,
      totalGbp,
      lookthroughShare: totalGbp > 0 ? row.lookthroughGbp / totalGbp : 0,
    });
  }
  return out.sort(
    (a, b) => b.totalGbp - a.totalGbp || a.issuer.localeCompare(b.issuer),
  );
}
