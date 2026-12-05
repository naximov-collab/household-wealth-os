/**
 * Portfolio risk maths over daily return series — pure, no I/O.
 */

export type ReturnSeries = {
  symbol: string;
  /** Daily simple returns, oldest → newest. */
  returns: number[];
};

/** Daily simple returns from closes (length closes − 1). */
export function dailyReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1]!;
    const cur = closes[i]!;
    if (!(prev > 0) || !Number.isFinite(cur)) continue;
    out.push(cur / prev - 1);
  }
  return out;
}

export function mean(xs: number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function sampleStdev(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = mean(xs)!;
  let sum = 0;
  for (const x of xs) sum += (x - m) ** 2;
  return Math.sqrt(sum / (xs.length - 1));
}

/** Annualised volatility from daily returns (√252). */
export function annualisedVol(daily: number[]): number | null {
  const s = sampleStdev(daily);
  return s == null ? null : s * Math.sqrt(252);
}

export function covariance(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const aa = a.slice(-n);
  const bb = b.slice(-n);
  const ma = mean(aa)!;
  const mb = mean(bb)!;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (aa[i]! - ma) * (bb[i]! - mb);
  return sum / (n - 1);
}

/** OLS beta of asset vs benchmark daily returns. */
export function beta(asset: number[], benchmark: number[]): number | null {
  const n = Math.min(asset.length, benchmark.length);
  if (n < 2) return null;
  const a = asset.slice(-n);
  const b = benchmark.slice(-n);
  const varB = covariance(b, b);
  if (varB == null || !(varB > 0)) return null;
  const cov = covariance(a, b);
  return cov == null ? null : cov / varB;
}

export function correlation(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const aa = a.slice(-n);
  const bb = b.slice(-n);
  const sa = sampleStdev(aa);
  const sb = sampleStdev(bb);
  if (sa == null || sb == null || !(sa > 0) || !(sb > 0)) return null;
  const cov = covariance(aa, bb);
  return cov == null ? null : cov / (sa * sb);
}

export type CorrCluster = {
  id: string;
  symbols: string[];
  avgCorr: number;
};

/** Greedy clusters: join symbols with corr ≥ threshold. */
export function correlationClusters(
  series: ReturnSeries[],
  threshold = 0.7,
): CorrCluster[] {
  const usable = series.filter((s) => s.returns.length >= 8);
  if (usable.length === 0) return [];

  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p !== x) {
      const root = find(p);
      parent.set(x, root);
      return root;
    }
    return x;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (const s of usable) parent.set(s.symbol, s.symbol);

  for (let i = 0; i < usable.length; i++) {
    for (let j = i + 1; j < usable.length; j++) {
      const c = correlation(usable[i]!.returns, usable[j]!.returns);
      if (c != null && c >= threshold) {
        union(usable[i]!.symbol, usable[j]!.symbol);
      }
    }
  }

  const groups = new Map<string, string[]>();
  for (const s of usable) {
    const root = find(s.symbol);
    const list = groups.get(root) ?? [];
    list.push(s.symbol);
    groups.set(root, list);
  }

  const clusters: CorrCluster[] = [];
  for (const [, symbols] of groups) {
    if (symbols.length < 2) continue;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < symbols.length; i++) {
      for (let j = i + 1; j < symbols.length; j++) {
        const sa = usable.find((u) => u.symbol === symbols[i])!;
        const sb = usable.find((u) => u.symbol === symbols[j])!;
        const c = correlation(sa.returns, sb.returns);
        if (c != null) {
          sum += c;
          count += 1;
        }
      }
    }
    const sorted = symbols.slice().sort();
    clusters.push({
      id: sorted[0]!,
      symbols: sorted,
      avgCorr: count > 0 ? sum / count : threshold,
    });
  }
  return clusters.sort((a, b) => b.symbols.length - a.symbols.length);
}

/** Effective number of bets from weights: 1 / Σ w². */
export function effectiveBets(weights: number[]): number | null {
  const positive = weights.filter((w) => w > 0);
  if (positive.length === 0) return null;
  const sum = positive.reduce((s, w) => s + w, 0);
  if (!(sum > 0)) return null;
  const norm = positive.map((w) => w / sum);
  const herfindahl = norm.reduce((s, w) => s + w * w, 0);
  return herfindahl > 0 ? 1 / herfindahl : null;
}
