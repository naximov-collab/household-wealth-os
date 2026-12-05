/**
 * Build the Scout universe seed from published index constituents.
 *
 * Sources (public Wikipedia / datasets GitHub — not the Worker):
 *   S&P 500      datasets/s-and-p-500-companies CSV
 *   Nasdaq-100   Wikipedia "List of NASDAQ-100 companies"
 *   FTSE 100/250 Wikipedia constituent tables
 *   STOXX 600    Wikipedia "STOXX Europe 600" components
 * Overlay: packages/api/data/scout-universe-curated.json (quality/growth/tags)
 * Trusts:  SMT/EWI look-through names from the web fixture (adjacency set)
 *
 * Usage: node scripts/universe-refresh.mjs
 * Writes packages/api/data/scout-universe-seed.json
 *
 * Heavy work stays here (roadmap A3) — never in the 10 ms Worker.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { applyUniverseAliases } from "./lib/universe-aliases.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(root, "packages/api/data/scout-universe-seed.json");
/** Wikipedia/Reuters codes → Yahoo codes, or null to drop (scripts/universe-resolve.mjs). */
const aliasPath = join(root, "packages/api/data/scout-universe-aliases.json");
const curatedPath = join(root, "packages/api/data/scout-universe-curated.json");
const lookthroughPath = join(
  root,
  "packages/web/src/features/markets/lib/lookthroughFixture.ts",
);

const UA = "WealthOS/0.5 (https://github.com/naximov-collab/wealth-os)";

const COUNTRY_SUFFIX = {
  "United Kingdom": ".L",
  UK: ".L",
  Germany: ".DE",
  France: ".PA",
  Netherlands: ".AS",
  Switzerland: ".SW",
  Italy: ".MI",
  Spain: ".MC",
  Sweden: ".ST",
  Denmark: ".CO",
  Norway: ".OL",
  Finland: ".HE",
  Belgium: ".BR",
  Austria: ".VI",
  Portugal: ".LS",
  Ireland: ".L",
  Poland: ".WA",
  Luxembourg: ".PA",
  "Czech Republic": ".PR",
  Greece: ".AT",
  Hungary: ".BD",
  Turkey: ".IS",
  Russia: "",
};

const GICS_TAGS = {
  "information technology": ["tech", "software"],
  technology: ["tech", "software"],
  "health care": ["healthcare"],
  healthcare: ["healthcare"],
  "consumer discretionary": ["consumer"],
  "consumer staples": ["consumer"],
  "consumer products": ["consumer"],
  financials: ["financials"],
  "financial services": ["financials"],
  banks: ["financials"],
  insurance: ["financials"],
  energy: ["energy"],
  industrials: ["industrials"],
  "communication services": ["software"],
  telecommunications: ["software"],
  utilities: ["defensives"],
  materials: ["industrials"],
  "real estate": ["financials"],
  "basic materials": ["industrials"],
  "basic resources": ["industrials"],
  "oil & gas": ["energy"],
  mining: ["industrials"],
  pharmaceuticals: ["healthcare"],
  biotechnology: ["healthcare"],
  semiconductors: ["semis", "ai"],
  software: ["software"],
  aerospace: ["defence"],
  defence: ["defence"],
  defense: ["defence"],
  "food & tobacco": ["consumer"],
  "food producers": ["consumer"],
  retail: ["consumer"],
  media: ["consumer"],
};

const CLUSTER_TAGS = new Set(["semis", "ai"]);
const GAP_TAGS = new Set([
  "healthcare",
  "europe",
  "japan",
  "financials",
  "defensives",
  "defence",
]);

const LEVERAGE_RE =
  /\b(3x|2x|leveraged|inverse|ultra\s?short|short\s+proshares|direxion)\b/i;
const LEVERAGE_TICKER_RE = /^(3L|3S|SQQQ|TQQQ|SPXU|SPXS|SDS|TZA|FAZ)/i;

function isYahooSymbol(symbol) {
  return /^[A-Za-z0-9^][A-Za-z0-9.^_=/-]{0,31}$/.test(symbol);
}

function stripWiki(s) {
  return String(s ?? "")
    .replace(/\{\{flag\|([^}]+)\}\}/gi, "$1")
    .replace(/\[\[[^\]]*?\|([^\]]+)\]\]/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/<ref[\s\S]*?<\/ref>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/'{2,}/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseWikiTable(wikitext, tableIdOrHeading) {
  const src = wikitext;
  let from = -1;
  if (tableIdOrHeading.startsWith("id=")) {
    const needle = `{| class="wikitable sortable" ${tableIdOrHeading}`;
    from = src.indexOf(needle);
    if (from < 0) {
      const idAt = src.indexOf(tableIdOrHeading);
      from = idAt >= 0 ? src.lastIndexOf("{|", idAt) : -1;
    }
  } else {
    const headingAt = src.indexOf(tableIdOrHeading);
    from = headingAt >= 0 ? src.indexOf("{|", headingAt) : -1;
  }
  if (from < 0) return [];
  const end = src.indexOf("\n|}", from);
  if (end < 0) return [];
  const block = src.slice(from, end);
  const rows = [];
  for (const raw of block.split(/\n\|-/)) {
    const line = raw.replace(/^\n?\|/, "").trim();
    if (!line || line.startsWith("!") || line.startsWith("{|")) continue;
    const cells = line.split(/\s*\|\|\s*/).map(stripWiki);
    if (cells.length >= 2) rows.push(cells);
  }
  return rows;
}

function yahooUs(symbol) {
  return symbol.replace(/\./g, "-").toUpperCase();
}

function yahooUk(ticker) {
  let t = ticker.replace(/\s+/g, "").replace(/\.$/, "");
  t = t.replace(/\./g, "-");
  if (!t) return "";
  if (t.endsWith(".L")) return t.toUpperCase();
  return `${t}.L`.toUpperCase();
}

function yahooEurope(ticker, country) {
  let t = ticker.replace(/\s+/g, "").replace(/\.$/, "");
  t = t.replace(/\./g, "-");
  if (!t) return "";
  if (/\.[A-Z]{1,2}$/i.test(t)) return t.toUpperCase();
  const suffix = COUNTRY_SUFFIX[country] ?? "";
  if (!suffix) return "";
  return `${t}${suffix}`.toUpperCase();
}

function tagsFromSector(sector, extra = []) {
  const low = String(sector ?? "").toLowerCase();
  const tags = new Set(extra);
  for (const [key, vals] of Object.entries(GICS_TAGS)) {
    if (low.includes(key)) vals.forEach((v) => tags.add(v));
  }
  if (low.includes("semi")) {
    tags.add("semis");
    tags.add("ai");
  }
  if (low.includes("software") || low.includes("technology")) tags.add("tech");
  return [...tags];
}

function proxiesFromTags(tags) {
  let growth = 0.42;
  let quality = 0.62;
  if (tags.includes("semis") || tags.includes("ai") || tags.includes("software")) {
    growth = 0.58;
    quality = 0.68;
  } else if (tags.includes("healthcare")) {
    growth = 0.48;
    quality = 0.78;
  } else if (tags.includes("financials")) {
    growth = 0.32;
    quality = 0.72;
  } else if (tags.includes("energy")) {
    growth = 0.22;
    quality = 0.65;
  } else if (tags.includes("consumer")) {
    growth = 0.38;
    quality = 0.7;
  } else if (tags.includes("defence")) {
    growth = 0.4;
    quality = 0.7;
  }
  return { growth, quality };
}

function isLeverage(symbol, name) {
  return LEVERAGE_RE.test(name) || LEVERAGE_TICKER_RE.test(symbol);
}

function add(map, row) {
  const symbol = row.symbol.trim().toUpperCase();
  if (!symbol || !isYahooSymbol(symbol)) return;
  const existing = map.get(symbol);
  if (!existing) {
    map.set(symbol, {
      symbol,
      name: row.name,
      tags: [...new Set(row.tags)],
      growth: row.growth,
      quality: row.quality,
      overlapsBookCluster: row.overlapsBookCluster,
      fillsCoverageGap: row.fillsCoverageGap,
      buyable: row.buyable,
      sets: [...new Set(row.sets)],
    });
    return;
  }
  existing.sets = [...new Set([...existing.sets, ...row.sets])];
  existing.tags = [...new Set([...existing.tags, ...row.tags])];
  existing.overlapsBookCluster =
    existing.overlapsBookCluster || row.overlapsBookCluster;
  existing.fillsCoverageGap = existing.fillsCoverageGap || row.fillsCoverageGap;
  if (row.buyable === false) existing.buyable = false;
  if (row.growth > existing.growth) existing.growth = row.growth;
  if (row.quality > existing.quality) existing.quality = row.quality;
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" } });
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
  return res.text();
}

async function fetchWiki(page) {
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json`;
  const raw = await fetchText(url);
  const data = JSON.parse(raw);
  const text = data?.parse?.wikitext?.["*"];
  if (!text) throw new Error(`Wikipedia ${page}: no wikitext`);
  return text;
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(",").map((h) => h.replace(/^"|"$/g, "").trim());
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = [];
    let cur = "";
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) {
        cols.push(cur);
        cur = "";
      } else cur += ch;
    }
    cols.push(cur);
    const obj = {};
    header.forEach((h, i) => {
      obj[h] = (cols[i] ?? "").trim();
    });
    rows.push(obj);
  }
  return rows;
}

function makeEntry({ symbol, name, sector, regionTags, sets }) {
  const tags = tagsFromSector(sector, regionTags);
  const { growth, quality } = proxiesFromTags(tags);
  const buyable = !isLeverage(symbol, name);
  return {
    symbol,
    name: name || symbol,
    tags,
    growth,
    quality,
    overlapsBookCluster: tags.some((t) => CLUSTER_TAGS.has(t)),
    fillsCoverageGap: tags.some((t) => GAP_TAGS.has(t)),
    buyable,
    sets,
  };
}

async function loadSp500(map) {
  const csv = await fetchText(
    "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv",
  );
  const before = map.size;
  for (const row of parseCsv(csv)) {
    const symbol = yahooUs(row.Symbol || row.symbol || "");
    const name = row.Security || row.Name || symbol;
    const sector = row["GICS Sector"] || row.Sector || "";
    add(map, makeEntry({ symbol, name, sector, regionTags: ["us"], sets: ["sp500"] }));
  }
  console.error(`sp500 +${map.size - before} (total ${map.size})`);
}

async function loadNasdaq100(map) {
  const wiki = await fetchWiki("List_of_NASDAQ-100_companies");
  const rows = parseWikiTable(wiki, 'id="constituents"');
  for (const cells of rows) {
    const symbol = yahooUs(cells[0] ?? "");
    const name = cells[1] ?? symbol;
    const sector = cells[2] ?? "";
    add(
      map,
      makeEntry({
        symbol,
        name,
        sector,
        regionTags: ["us"],
        sets: ["nasdaq100"],
      }),
    );
  }
}

async function loadFtse(map, page, setId) {
  const wiki = await fetchWiki(page);
  const rows = parseWikiTable(wiki, 'id="constituents"');
  for (const cells of rows) {
    const name = cells[0] ?? "";
    const ticker = cells[1] ?? "";
    const sector = cells[2] ?? "";
    const symbol = yahooUk(ticker);
    add(
      map,
      makeEntry({
        symbol,
        name,
        sector,
        regionTags: ["uk", "europe"],
        sets: [setId, "ftse350"],
      }),
    );
  }
}

async function loadStoxx(map) {
  const wiki = await fetchWiki("STOXX_Europe_600");
  const rows = parseWikiTable(wiki, "==Index components==");
  for (const cells of rows) {
    const ticker = cells[0] ?? "";
    const name = cells[1] ?? ticker;
    const sector = cells[2] ?? "";
    const country = cells[3] ?? "";
    const symbol = yahooEurope(ticker, country);
    if (!symbol) continue;
    const regionTags = ["europe"];
    if (country === "United Kingdom" || country === "UK") regionTags.push("uk");
    if (country === "Japan") regionTags.push("japan");
    add(
      map,
      makeEntry({
        symbol,
        name,
        sector,
        regionTags,
        sets: ["stoxx600"],
      }),
    );
  }
}

function loadCurated(map) {
  const curated = JSON.parse(readFileSync(curatedPath, "utf8"));
  for (const row of curated) {
    add(map, {
      ...row,
      sets: [...new Set([...(row.sets ?? []), "curated"])],
    });
  }
}

function loadTrusts(map) {
  const src = readFileSync(lookthroughPath, "utf8");
  const lines = [
    ...src.matchAll(
      /underlying:\s*"([^"]+)"[\s\S]*?name:\s*"([^"]+)"[\s\S]*?theme:\s*"([^"]+)"/g,
    ),
  ];
  for (const m of lines) {
    const symbol = m[1];
    if (symbol.includes("SPACE") || symbol.includes("PSI") || symbol.includes("MODERNA")) {
      continue; // private / not a Yahoo listing
    }
    const name = m[2];
    const theme = m[3];
    const yahoo = symbol.includes(".") ? symbol : yahooUs(symbol);
    add(
      map,
      makeEntry({
        symbol: yahoo === "MODERNA" ? "MRNA" : yahoo,
        name,
        sector: theme,
        regionTags: [theme],
        sets: ["trusts"],
      }),
    );
  }
}

function summarise(items) {
  const counts = {};
  for (const it of items) {
    for (const s of it.sets ?? []) counts[s] = (counts[s] ?? 0) + 1;
  }
  return {
    count: items.length,
    unique: new Set(items.map((i) => i.symbol)).size,
    buyable: items.filter((i) => i.buyable).length,
    notBuyable: items.filter((i) => !i.buyable).map((i) => i.symbol),
    sets: counts,
    asOf: new Date().toISOString().slice(0, 10),
  };
}

async function main() {
  const map = new Map();
  await loadSp500(map);
  await loadNasdaq100(map);
  await loadFtse(map, "FTSE_100_Index", "ftse100");
  await loadFtse(map, "FTSE_250_Index", "ftse250");
  await loadStoxx(map);
  loadTrusts(map);
  loadCurated(map);

  let aliases = {};
  try {
    aliases = JSON.parse(readFileSync(aliasPath, "utf8"));
  } catch {
    aliases = {};
  }
  const items = applyUniverseAliases([...map.values()], aliases);
  const summary = summarise(items);
  if (summary.unique < 800) {
    throw new Error(`Universe too small (${summary.unique}) — fetch likely failed`);
  }
  writeFileSync(outPath, `${JSON.stringify(items)}\n`);
  console.log(JSON.stringify({ ...summary, wrote: outPath }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
