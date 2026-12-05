/**
 * Diagnose why bank→cashflow income/spend looks wrong.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Use vitest-free path: dynamic import of compiled isn't available; reimplement thin analysis
// by spawning through core package via npx tsx if needed — instead inline minimal parse.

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

function loadSearch(path) {
  const lines = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
  const h = splitCsvLine(lines[0]).map((x) => x.trim().toLowerCase());
  return lines.slice(1).map((l) => {
    const c = splitCsvLine(l);
    const o = {};
    h.forEach((k, i) => (o[k] = c[i] ?? ""));
    return o;
  });
}

const searchPath =
  "D:/Downloads/Telegram/Monzo Data Export - Search (4 August 2026 at 22_00).csv";
const rows = loadSearch(searchPath);
console.log("search rows", rows.length);

// amount stats
let inSum = 0,
  outSum = 0,
  inN = 0,
  outN = 0;
const byCat = new Map();
for (const r of rows) {
  const amt = Number(r.amount);
  if (!Number.isFinite(amt) || amt === 0) continue;
  const cat = r.categories || "uncat";
  const prev = byCat.get(cat) || { in: 0, out: 0, nIn: 0, nOut: 0 };
  if (amt > 0) {
    inSum += amt;
    inN++;
    prev.in += amt;
    prev.nIn++;
  } else {
    outSum += -amt;
    outN++;
    prev.out += -amt;
    prev.nOut++;
  }
  byCat.set(cat, prev);
}

// date range
const dates = rows
  .map((r) => r.created)
  .filter(Boolean)
  .map((d) => {
    const part = d.replace(/"/g, "").split(",")[0].trim();
    const m = part.match(/(\d+)\/(\d+)\/(\d+)/);
    if (!m) return null;
    let y = +m[3];
    if (y < 100) y += 2000;
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  })
  .filter(Boolean)
  .sort();
console.log("date range", dates[0], dates[dates.length - 1]);
const months =
  (() => {
    const [y1, m1] = dates[0].split("-").map(Number);
    const [y2, m2] = dates[dates.length - 1].split("-").map(Number);
    return Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1);
  })();
console.log("span months", months);
console.log("total in", inSum.toFixed(0), "out", outSum.toFixed(0));
console.log("avg in/mo", (inSum / months).toFixed(0), "out/mo", (outSum / months).toFixed(0));

console.log("\nBy category (monthly avg if full span):");
const sorted = [...byCat.entries()].sort(
  (a, b) => b[1].in + b[1].out - (a[1].in + a[1].out),
);
for (const [cat, v] of sorted.slice(0, 20)) {
  console.log(
    cat.padEnd(20),
    "in/mo",
    (v.in / months).toFixed(0).padStart(8),
    "out/mo",
    (v.out / months).toFixed(0).padStart(8),
    "n",
    v.nIn + v.nOut,
  );
}

// Top income descriptions
const incomeRows = rows
  .filter((r) => Number(r.amount) > 0)
  .map((r) => ({
    title: r.title,
    amt: Number(r.amount),
    cat: r.categories,
  }));
const byTitle = new Map();
for (const r of incomeRows) {
  const k = (r.title || "?").slice(0, 40);
  byTitle.set(k, (byTitle.get(k) || 0) + r.amt);
}
console.log("\nTop inflow titles:");
[...byTitle.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 15)
  .forEach(([t, a]) => console.log(a.toFixed(0).padStart(10), t));
