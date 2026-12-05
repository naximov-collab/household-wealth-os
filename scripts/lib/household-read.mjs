/**
 * Read-only view of the household store for the local AI access server
 * (scripts/wealth-mcp.mjs). Pure helpers: decrypt the envelope exactly as the
 * website does (features/sync/householdCrypto.ts), mask bank identifiers, and
 * shape stored figures. Nothing here writes, and nothing recomputes the app's
 * own maths: values are the ones the website saved, with their dates.
 */

/** The one statement the server runs against the household table. */
export const HOUSEHOLD_SQL = "SELECT payload FROM household_blob WHERE id = 1";

/** Non-household tables that help with debugging (tickers and alert text only). */
export const SERVER_STATE_SQL = [
  "SELECT source, COUNT(*) AS n FROM symbols GROUP BY source",
  "SELECT symbol FROM symbols WHERE source = 'held' ORDER BY symbol",
  "SELECT symbol, kind, message, fired_at FROM alerts ORDER BY fired_at DESC LIMIT 20",
  "SELECT as_of, session_day, updated_at, length(candle) AS candle_bytes, length(brief) AS brief_bytes FROM scout_tape_scores WHERE id = 1",
];

/** Rows from `wrangler d1 execute --json` output (first statement). Null when unreadable. */
export function rowsFromWranglerJson(stdout) {
  const text = String(stdout ?? "");
  const start = text.indexOf("[");
  if (start < 0) return null;
  try {
    const doc = JSON.parse(text.slice(start));
    const results = Array.isArray(doc) ? doc[0]?.results : null;
    return Array.isArray(results) ? results : null;
  } catch {
    return null;
  }
}

/** 64 hex characters, trimmed (a Windows prompt can leave CR/LF). */
export function normaliseKeyHex(raw) {
  const hex = String(raw ?? "").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("The household key must be 64 hex characters.");
  return hex;
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Same rules as the website: v2 = gzip; v1 = raw JSON, or gzip mislabelled as v1. */
async function decodePlaintext(version, bytes) {
  if (version === 2) return gunzip(bytes);
  try {
    JSON.parse(new TextDecoder().decode(bytes));
    return bytes;
  } catch {
    return gunzip(bytes);
  }
}

/** Decrypt the stored envelope into { updatedAt, lastClientId, bags }. */
export async function decryptHouseholdEnvelope(keyHex, envelope) {
  const key = await crypto.subtle.importKey(
    "raw",
    Buffer.from(normaliseKeyHex(keyHex), "hex"),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const iv = Buffer.from(String(envelope?.iv ?? ""), "base64");
  const ciphertext = Buffer.from(String(envelope?.ciphertext ?? ""), "base64");
  let opened;
  try {
    opened = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error("The household key does not open the stored data (wrong key?).");
  }
  const plain = await decodePlaintext(envelope.v, new Uint8Array(opened));
  const parsed = JSON.parse(new TextDecoder().decode(plain));
  return {
    updatedAt: parsed.updatedAt ?? envelope.updatedAt ?? null,
    lastClientId: parsed.lastClientId ?? envelope.lastClientId ?? null,
    bags: parsed.bags && typeof parsed.bags === "object" ? parsed.bags : {},
  };
}

const MASKS = [
  // IBAN (GB29 NWBK 6016 1331 9268 19 and the unspaced form)
  [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g, "[iban]"],
  // Card numbers: 16 digits, optionally grouped
  [/\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, "[card]"],
  // UK sort code, with an account number after it when present
  [/\b\d{2}-\d{2}-\d{2}(?:[ ,/]+\d{8})?\b/g, "[sort code]"],
  // An 8-digit account number named as such
  [/\b(acc(?:ount)?\.?\s*(?:no\.?|number|#)?\s*:?\s*)\d{8}\b/gi, "$1[account]"],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email]"],
];

/** Mask bank and contact identifiers in any text the server returns. */
export function redact(text) {
  let out = String(text);
  for (const [re, sub] of MASKS) out = out.replace(re, sub);
  return out;
}

function parseBag(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function countItems(value) {
  if (Array.isArray(value)) return value.length;
  if (!value || typeof value !== "object") return null;
  const lists = Object.entries(value).filter(([, v]) => Array.isArray(v));
  if (lists.length === 0) return null;
  return Object.fromEntries(lists.map(([k, v]) => [k, v.length]));
}

/** One line per saved section: size, list lengths, its own saved-at time. */
export function sectionsOverview(file) {
  return Object.keys(file.bags)
    .sort()
    .map((name) => {
      const raw = file.bags[name];
      const value = parseBag(raw);
      return {
        section: name,
        bytes: raw.length,
        items: countItems(value),
        updatedAt: value && typeof value === "object" && !Array.isArray(value) ? (value.updatedAt ?? null) : null,
      };
    });
}

function snapshotOf(file) {
  return parseBag(file.bags["hl-portfolio-snapshot-v2"] ?? "null");
}

/** HL holdings as saved: ticker override, quantity, cost and the stored £ value. */
export function holdingsTable(file) {
  const snap = snapshotOf(file);
  const overrides = parseBag(file.bags["wealth-os-holding-overrides-v1"] ?? "null")?.overrides ?? [];
  const byKey = new Map(overrides.filter((o) => o?.key).map((o) => [o.key, o]));
  const rows = [];
  for (const h of snap?.holdings ?? []) {
    const key = `${h.owner}|${h.account}|${h.stock}`;
    const o = byKey.get(key);
    const qty = o?.heldQty ?? h.heldQty ?? 0;
    const value = o?.marketValueGbp ?? snap?.marketValues?.[key] ?? null;
    rows.push({
      owner: h.owner,
      account: h.account,
      holding: o?.displayName ?? h.stock,
      ticker: o?.yahooTicker ?? null,
      quantity: qty,
      costGbp: o?.heldCost ?? h.heldCost ?? null,
      valueGbp: typeof value === "number" ? Math.round(value * 100) / 100 : null,
      open: qty > 0,
    });
  }
  const open = rows.filter((r) => r.open);
  const sum = (k) => open.reduce((s, r) => s + (typeof r[k] === "number" ? r[k] : 0), 0);
  return {
    pricesAsOf: snap?.pricesAsOf ?? null,
    openLines: open.length,
    closedLines: rows.length - open.length,
    linesWithoutValue: open.filter((r) => r.valueGbp == null).map((r) => r.holding),
    totalValueGbp: Math.round(sum("valueGbp")),
    totalCostGbp: Math.round(sum("costGbp")),
    rows: open,
  };
}

/** Latest saved monthly mark per area (equity, private, crypto, property). */
export function latestValuations(file) {
  const bag = parseBag(file.bags["wealth-os-valuation-snapshots-v1"] ?? "null");
  const latest = {};
  for (const s of bag?.snapshots ?? []) {
    if (!s?.domain || !(s.month >= (latest[s.domain]?.month ?? ""))) continue;
    latest[s.domain] = { month: s.month, valueGbp: s.valueGbp };
  }
  return latest;
}

/** A section as pretty JSON, masked, in pages of `cap` characters. */
export function readSectionPage(file, name, offset = 0, cap = 40_000) {
  const raw = file.bags[name];
  if (raw == null) {
    return { error: `No section named ${name}. Use wealth_overview for the list.` };
  }
  const value = parseBag(raw);
  const text = redact(value == null ? raw : JSON.stringify(value, null, 1));
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  const end = Math.min(text.length, start + cap);
  return {
    section: name,
    totalChars: text.length,
    offset: start,
    nextOffset: end < text.length ? end : null,
    text: text.slice(start, end),
  };
}
