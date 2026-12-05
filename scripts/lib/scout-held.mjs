/**
 * The household's held tickers as the website last synced them to D1
 * (`symbols` with source 'held': HL holdings plus coins on the Crypto page).
 * Shared by the nightly weekly scan (scout-candle.mjs) and brief (scout-brief.mjs),
 * so both list the same holdings instead of an old desktop copy.
 */

const HELD_SQL = "SELECT symbol FROM symbols WHERE source='held'";

/**
 * Held tickers from `wrangler d1 execute --json` output. Null when unreadable.
 * @param {string} stdout
 * @returns {string[] | null}
 */
function heldFromD1Json(stdout) {
  const start = String(stdout ?? "").indexOf("[");
  if (start < 0) return null;
  let doc;
  try {
    doc = JSON.parse(String(stdout).slice(start));
  } catch {
    return null;
  }
  const results = Array.isArray(doc) ? doc[0]?.results : null;
  if (!Array.isArray(results)) return null;
  const out = [];
  for (const row of results) {
    const symbol = String(row?.symbol ?? "").trim().toUpperCase();
    if (/^[A-Z0-9^][A-Z0-9.^=_-]{0,23}$/.test(symbol)) out.push(symbol);
  }
  return [...new Set(out)];
}

/** A coin's chart series (BTC-GBP, SHIB-USD): not a share. */
export function isCoinSymbol(symbol) {
  return /-(GBP|USD|EUR)$/i.test(String(symbol));
}

/**
 * Read the held list through the caller's wrangler runner. Null when D1 can't be
 * read or holds nothing, so the caller can fall back to its desktop copy.
 * @param {(args: string[], timeoutMs?: number) => Promise<string>} runWrangler
 * @param {"--remote" | "--local"} where
 */
export async function readHeldFromD1(runWrangler, where) {
  try {
    const out = await runWrangler(["d1", "execute", "wealth-os", where, "--json", "--command", HELD_SQL], 90_000);
    const held = heldFromD1Json(out);
    return held && held.length > 0 ? held : null;
  } catch {
    return null;
  }
}
