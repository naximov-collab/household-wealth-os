/**
 * Universe ticker aliases: Wikipedia/Reuters codes → Yahoo codes.
 * `null` means drop the name (taken over, delisted, or already listed under
 * its working code). Pure; shared by universe-refresh and universe-resolve.
 */

/** Exchange suffix of a Yahoo code ("" for US listings). */
function yahooSuffix(symbol) {
  const m = String(symbol).toUpperCase().match(/\.([A-Z]{1,3})$/);
  return m ? m[1] : "";
}

/**
 * Yahoo search quotes worth trying for a broken code: equities on the same
 * exchange, best first. Returns codes only.
 * @param {string} symbol
 * @param {Array<{ symbol?: string, quoteType?: string, score?: number }>} quotes
 */
export function pickYahooMatch(symbol, quotes) {
  const suffix = yahooSuffix(symbol);
  const out = [];
  for (const q of quotes ?? []) {
    const code = String(q?.symbol ?? "").toUpperCase();
    if (!code || q?.quoteType !== "EQUITY") continue;
    if (yahooSuffix(code) !== suffix) continue;
    if (!out.includes(code)) out.push(code);
  }
  return out;
}

/**
 * Apply aliases to seed rows: rename, merge into an existing row of the same
 * code (sets and tags unioned), or drop.
 * @param {Array<Record<string, any>>} seed
 * @param {Record<string, string | null>} aliases
 */
export function applyUniverseAliases(seed, aliases) {
  /** @type {Map<string, Record<string, any>>} */
  const bySymbol = new Map();
  for (const row of seed) {
    const from = String(row.symbol ?? "").toUpperCase();
    if (!from) continue;
    const mapped = Object.prototype.hasOwnProperty.call(aliases, from) ? aliases[from] : from;
    if (mapped == null) continue;
    const symbol = String(mapped).toUpperCase();
    const existing = bySymbol.get(symbol);
    if (!existing) {
      bySymbol.set(symbol, { ...row, symbol });
      continue;
    }
    existing.sets = [...new Set([...(existing.sets ?? []), ...(row.sets ?? [])])];
    existing.tags = [...new Set([...(existing.tags ?? []), ...(row.tags ?? [])])];
  }
  return [...bySymbol.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}
