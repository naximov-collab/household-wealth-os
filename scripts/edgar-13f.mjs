/**
 * Pull latest 13F-HR information tables for Scout's smart-money managers.
 *
 * Heavy work stays here (roadmap A3) — never in the 10 ms Worker.
 *
 * Usage:
 *   node scripts/edgar-13f.mjs
 *   node scripts/edgar-13f.mjs --dry-run
 *
 * Writes packages/api/data/smart-money.json
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages/api/data/scout-universe-seed.json");
const outPath = join(root, "packages/api/data/smart-money.json");
const outPathWeb = join(
  root,
  "packages/web/src/features/markets/data/smart-money.json",
);

const UA = "WealthOS contact@example.com";

const MANAGERS = [
  { id: "berkshire", label: "Berkshire", cik: "0001067983" },
  { id: "ark", label: "ARK", cik: "0001697748" },
  { id: "baillie-gifford", label: "Baillie Gifford", cik: "0001088875" },
];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json, text/html, application/xml, text/xml, */*",
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${url} → HTTP ${res.status} ${body.slice(0, 120)}`);
  }
  return res.text();
}

async function fetchJson(url) {
  const text = await fetchText(url);
  return JSON.parse(text);
}

function padCik(cik) {
  return String(cik).replace(/\D/g, "").padStart(10, "0");
}

function decodeXml(s) {
  return String(s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}>([^<]*)</${name}>`, "i"));
  return m ? decodeXml(m[1].trim()) : "";
}

function normName(s) {
  return decodeXml(s)
    .toUpperCase()
    .replace(/[^A-Z0-9&]+/g, " ")
    .replace(
      /\b(INC|INCORPORATED|CORP|CORPORATION|LTD|LIMITED|PLC|CO|COMPANY|CLASS|COM|COMMON|ORDINARY|SHARES?|THE|HOLDINGS?|GROUP|ADR|ADS)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Alias map for frequent 13F issuer strings → Yahoo tickers. */
const ALIASES = new Map(
  Object.entries({
    NVIDIA: "NVDA",
    "AMAZON COM": "AMZN",
    AMAZON: "AMZN",
    ALPHABET: "GOOGL",
    "ALPHABET INC": "GOOGL",
    "ALPHABET INC CLASS A": "GOOGL",
    "ALPHABET INC CLASS C": "GOOG",
    "META PLATFORMS": "META",
    FACEBOOK: "META",
    TESLA: "TSLA",
    MICROSOFT: "MSFT",
    APPLE: "AAPL",
    MERCADOLIBRE: "MELI",
    "ASML HOLDING": "ASML",
    "ASML HOLDING N V": "ASML",
    NETFLIX: "NFLX",
    "TAIWAN SEMICONDUCTOR": "TSM",
    "TAIWAN SEMICONDUCTOR MFG": "TSM",
    SPOTIFY: "SPOT",
    "BERKSHIRE HATHAWAY": "BRK-B",
    "NU HOLDINGS": "NU",
  }).map(([k, v]) => [normName(k), v]),
);

function buildNameIndex(seed) {
  const byName = new Map();
  for (const row of seed) {
    const sym = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    if (!sym || sym.includes(".") || sym.includes("-")) continue;
    const key = normName(row.name ?? "");
    if (!key) continue;
    if (!byName.has(key)) byName.set(key, sym);
  }
  return byName;
}

function resolveSymbol(issuerName, nameIndex) {
  const key = normName(issuerName);
  if (!key) return null;
  if (ALIASES.has(key)) return ALIASES.get(key);
  if (nameIndex.has(key)) return nameIndex.get(key);
  return null;
}

function latest13f(submissions) {
  const recent = submissions?.filings?.recent;
  if (!recent?.form) return null;
  for (let i = 0; i < recent.form.length; i++) {
    if (recent.form[i] === "13F-HR") {
      return {
        accession: recent.accessionNumber[i],
        period: recent.reportDate[i],
        filed: recent.filingDate[i],
        primaryDocument: recent.primaryDocument[i],
      };
    }
  }
  return null;
}

function pickInfoTableHref(indexHtml, accession) {
  const hrefs = [...indexHtml.matchAll(/href="([^"]+\.xml)"/gi)].map((m) =>
    m[1].replace(/&amp;/g, "&"),
  );
  const bare = hrefs
    .map((h) => {
      const i = h.indexOf("/Archives/");
      return i >= 0 ? h.slice(i) : h;
    })
    .filter((h) => !/\/xslForm13F_/i.test(h))
    .filter((h) => !/primary_doc\.xml$/i.test(h));
  if (bare.length === 0) {
    throw new Error(`No infoTable XML in index for ${accession}`);
  }
  // Prefer names that look like information tables
  const preferred =
    bare.find((h) => /infotable|form13f|information/i.test(h)) ?? bare[0];
  return preferred.startsWith("http")
    ? preferred
    : `https://www.sec.gov${preferred}`;
}

function parseInfoTable(xml) {
  const blocks = [...xml.matchAll(/<infoTable>[\s\S]*?<\/infoTable>/gi)].map(
    (m) => m[0],
  );
  /** @type {Map<string, { name: string; cusip: string; value: number; shares: number }>} */
  const byCusip = new Map();
  for (const b of blocks) {
    const cusip = tag(b, "cusip").toUpperCase();
    const name = tag(b, "nameOfIssuer");
    const value = Number(tag(b, "value") || 0);
    const shares = Number(tag(b, "sshPrnamt") || 0);
    if (!cusip || !(value > 0)) continue;
    const cur = byCusip.get(cusip) ?? {
      name,
      cusip,
      value: 0,
      shares: 0,
    };
    cur.value += value;
    cur.shares += shares;
    if (!cur.name && name) cur.name = name;
    byCusip.set(cusip, cur);
  }
  return [...byCusip.values()];
}

async function pullManager(manager, nameIndex) {
  const cik10 = padCik(manager.cik);
  const cikNum = Number(cik10);
  const sub = await fetchJson(
    `https://data.sec.gov/submissions/CIK${cik10}.json`,
  );
  await sleep(200);
  const filing = latest13f(sub);
  if (!filing) throw new Error(`No 13F-HR for ${manager.label}`);
  const accNd = filing.accession.replace(/-/g, "");
  const indexUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNd}/${filing.accession}-index.htm`;
  const indexHtml = await fetchText(indexUrl);
  await sleep(200);
  const tableUrl = pickInfoTableHref(indexHtml, filing.accession);
  const xml = await fetchText(tableUrl);
  await sleep(200);
  const positions = parseInfoTable(xml);
  const total = positions.reduce((s, p) => s + p.value, 0);
  const holdings = [];
  let matched = 0;
  for (const p of positions) {
    const symbol = resolveSymbol(p.name, nameIndex);
    if (!symbol) continue;
    matched += 1;
    const weight = total > 0 ? p.value / total : 0;
    holdings.push({
      symbol,
      name: p.name,
      cusip: p.cusip,
      value: p.value,
      weight: Math.round(weight * 1e6) / 1e6,
    });
  }
  holdings.sort((a, b) => b.weight - a.weight);
  return {
    id: manager.id,
    label: manager.label,
    cik: cik10,
    accession: filing.accession,
    period: filing.period,
    filed: filing.filed,
    positionCount: positions.length,
    matchedCount: matched,
    totalValue: total,
    holdings,
  };
}

function aggregate(managers) {
  /** @type {Map<string, { symbol: string; name: string; weight: number; managers: Set<string>; labels: Set<string> }>} */
  const bySym = new Map();
  for (const m of managers) {
    for (const h of m.holdings) {
      const cur = bySym.get(h.symbol) ?? {
        symbol: h.symbol,
        name: h.name,
        weight: 0,
        managers: new Set(),
        labels: new Set(),
      };
      cur.weight = Math.max(cur.weight, h.weight);
      cur.managers.add(m.id);
      cur.labels.add(m.label);
      if (h.name) cur.name = h.name;
      bySym.set(h.symbol, cur);
    }
  }
  return [...bySym.values()]
    .map((r) => ({
      symbol: r.symbol,
      name: r.name,
      weight: Math.round(r.weight * 1e6) / 1e6,
      managerCount: r.managers.size,
      managers: [...r.managers].sort(),
      managerLabels: [...r.labels].sort(),
    }))
    .sort(
      (a, b) =>
        b.managerCount - a.managerCount ||
        b.weight - a.weight ||
        a.symbol.localeCompare(b.symbol),
    );
}

async function main() {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const nameIndex = buildNameIndex(seed);
  console.log(
    `Seed US-ish names indexed: ${nameIndex.size}; managers: ${MANAGERS.length}`,
  );
  if (dryRun) {
    console.log("Dry run — skipping EDGAR pulls");
    return;
  }

  const managers = [];
  for (const m of MANAGERS) {
    console.log(`Pulling ${m.label} (${m.cik})…`);
    const row = await pullManager(m, nameIndex);
    console.log(
      `  ${row.period} · ${row.positionCount} positions · ${row.matchedCount} matched to Scout`,
    );
    managers.push(row);
  }

  const items = aggregate(managers);
  const out = {
    asOf: new Date().toISOString().slice(0, 10),
    source: "sec-13f",
    managerCount: managers.length,
    itemCount: items.length,
    managers: managers.map(({ holdings, ...meta }) => ({
      ...meta,
      topHoldings: holdings.slice(0, 25),
    })),
    items,
  };
  writeFileSync(outPath, `${JSON.stringify(out)}\n`);
  writeFileSync(outPathWeb, `${JSON.stringify(out)}\n`);
  console.log(
    `Wrote ${outPath} and web copy (${items.length} Scout-matched names; ${items.filter((i) => i.managerCount >= 2).length} in ≥2 books)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
