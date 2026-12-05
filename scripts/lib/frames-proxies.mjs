/**
 * 0–1 Scout proxies from one SEC Frames row.
 * Null means that half’s inputs never arrived. A computed 0.5 is kept —
 * the engine must not treat 0.5 as “missing”.
 * Growth here is one period of revenue divided by assets (turnover).
 */

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

export function scoreFramesProxies(row) {
  let growth = null;
  let quality = null;
  const revenue = row?.revenue;
  if (revenue != null && row.netIncome != null && revenue > 0) {
    quality = clamp01(0.45 + row.netIncome / revenue);
  }
  if (row?.operatingCashFlow != null && revenue != null && revenue > 0) {
    const cash = clamp01(0.4 + row.operatingCashFlow / revenue);
    quality = quality == null ? cash : Math.max(quality, cash);
  }
  if (revenue != null && row?.assets != null && row.assets > 0) {
    const turn = revenue / row.assets;
    growth = clamp01(0.35 + turn * 0.4);
  }
  return {
    growth: growth == null ? null : round3(growth),
    quality: quality == null ? null : round3(quality),
  };
}
