import { readFileSync } from "node:fs";

function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQ = !inQ;
    } else if (c === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function load(path) {
  const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  const h = splitCsvLine(lines[0]).map((x) => x.trim());
  const rows = lines.slice(1).map((l) => {
    const c = splitCsvLine(l);
    const o = {};
    h.forEach((k, i) => {
      o[k] = c[i] ?? "";
    });
    return o;
  });
  return { h, rows };
}

const fullPath =
  "D:/Downloads/Telegram/Monzo Data Export - CSV (Tuesday, 4 August 2026).csv";
const searchPath =
  "D:/Downloads/Telegram/Monzo Data Export - Search (4 August 2026 at 22_00).csv";

const full = load(fullPath);
console.log("FULL headers", full.h);
const types = {};
for (const r of full.rows) types[r.Type] = (types[r.Type] || 0) + 1;
console.log("types", types, "n", full.rows.length);

const notePatterns = {};
for (const r of full.rows) {
  const n = (r["Notes and #tags"] || "").toLowerCase();
  if (!n.includes("flex") && r.Type !== "Flex") continue;
  const key = n.replace(/\d+/g, "N").slice(0, 80) || `(empty type=${r.Type})`;
  notePatterns[key] = (notePatterns[key] || 0) + 1;
}
console.log(
  "flex-related notes",
  Object.entries(notePatterns)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25),
);

// Card payment + same day flex purchase
const cardKeys = new Map();
for (const r of full.rows) {
  if (r.Type === "Card payment" && Number(r.Amount) < 0) {
    const k = `${r.Date}|${r.Amount}|${r.Name || ""}`;
    cardKeys.set(k, r);
  }
}
let dualSameDay = 0;
const duals = [];
for (const r of full.rows) {
  const notes = r["Notes and #tags"] || "";
  if (
    r.Type === "Flex" &&
    Number(r.Amount) < 0 &&
    /paid for by flex/i.test(notes)
  ) {
    const k = `${r.Date}|${r.Amount}|${r.Name || ""}`;
    if (cardKeys.has(k)) {
      dualSameDay++;
      if (duals.length < 3) duals.push({ card: cardKeys.get(k), flex: r });
    }
  }
}
console.log("same day/name/amount card + Paid for by Flex", dualSameDay);
console.log("example dual", duals[0]);

// Match by Transaction ID across files?
const search = load(searchPath);
console.log("SEARCH headers", search.h, "n", search.rows.length);
const fullIds = new Set(full.rows.map((r) => r["Transaction ID"]));
const searchIds = search.rows.map((r) => r.id);
let overlap = 0;
for (const id of searchIds) if (fullIds.has(id)) overlap++;
console.log("ID overlap full∩search", overlap, "of", searchIds.length);

// Search balance? none
// Last amounts on full for flex instalment pattern
const instalments = full.rows.filter((r) =>
  /instalment/i.test(r["Notes and #tags"] || ""),
);
console.log("instalment rows", instalments.length);
console.log(
  "sample instalment",
  instalments.slice(0, 2).map((r) => ({
    type: r.Type,
    amt: r.Amount,
    notes: r["Notes and #tags"],
    name: r.Name,
    cat: r.Category,
  })),
);

// Flex limit / pot balance signals
const limits = full.rows.filter((r) => /limit change|flex balance/i.test(JSON.stringify(r)));
console.log("limit-ish", limits.length);
