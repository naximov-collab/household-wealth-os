/**
 * Newton–Raphson XIRR.
 */
import type { Cashflow } from "./performanceTypes.js";
import { yearFraction } from "./performanceTypes.js";

/**
 * Newton–Raphson XIRR. Returns annual rate (e.g. 0.12 = 12%) or null if unsolvable.
 */
export function xirr(cashflows: Cashflow[], guess = 0.1): number | null {
  const cfs = cashflows
    .filter((c) => Number.isFinite(c.amount) && c.amount !== 0 && c.date)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  if (cfs.length < 2) return null;

  const hasPos = cfs.some((c) => c.amount > 0);
  const hasNeg = cfs.some((c) => c.amount < 0);
  if (!hasPos || !hasNeg) return null;

  const t0 = cfs[0].date;
  const yfs = cfs.map((c) => yearFraction(t0, c.date));
  if (!yfs.some((yf) => yf > 0)) return null;

  // NPV residual tolerance relative to gross cash so £1m books converge like £1k ones
  const gross = cfs.reduce((s, c) => s + Math.abs(c.amount), 0);
  const tol = gross * 1e-10;

  const npv = (rate: number): number => {
    let sum = 0;
    for (let i = 0; i < cfs.length; i++) {
      sum += cfs[i].amount / Math.pow(1 + rate, yfs[i]);
    }
    return sum;
  };

  const dNpv = (rate: number): number => {
    let sum = 0;
    for (let i = 0; i < cfs.length; i++) {
      const yf = yfs[i];
      if (yf === 0) continue;
      sum -= (yf * cfs[i].amount) / Math.pow(1 + rate, yf + 1);
    }
    return sum;
  };

  let rate = Number.isFinite(guess) && guess > -1 ? guess : 0.1;
  for (let i = 0; i < 100; i++) {
    const f = npv(rate);
    const df = dNpv(rate);
    if (!Number.isFinite(f) || !Number.isFinite(df) || Math.abs(df) < 1e-12) {
      break;
    }
    if (Math.abs(f) <= tol) return rate;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.999999) {
      // Overshot below −100%: the root is likely a deep loss — step towards −1
      rate = (rate - 1) / 2;
      continue;
    }
    if (Math.abs(next - rate) < 1e-14) break;
    rate = next;
  }

  // Fallback: bracket a sign change on a rate grid, then bisect (monotone-safe)
  const grid = [
    -0.9999, -0.999, -0.99, -0.95, -0.9, -0.8, -0.6, -0.4, -0.2, -0.1, 0,
    0.1, 0.2, 0.4, 0.7, 1, 2, 5, 10, 100, 1000,
  ];
  let lo = NaN;
  let hi = NaN;
  let bestDist = Infinity;
  let prevR = grid[0];
  let prevF = npv(prevR);
  for (let k = 1; k < grid.length; k++) {
    const r = grid[k];
    const f = npv(r);
    if (Number.isFinite(prevF) && Number.isFinite(f) && prevF * f <= 0) {
      const dist = Math.min(Math.abs(prevR), Math.abs(r));
      if (dist < bestDist) {
        bestDist = dist;
        lo = prevR;
        hi = r;
      }
    }
    prevR = r;
    prevF = f;
  }
  if (!Number.isFinite(lo)) return null;

  let flo = npv(lo);
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (!Number.isFinite(fm)) return null;
    if (Math.abs(fm) <= tol) return mid;
    if (flo * fm <= 0) {
      hi = mid;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  const root = (lo + hi) / 2;
  return Number.isFinite(root) ? root : null;
}

