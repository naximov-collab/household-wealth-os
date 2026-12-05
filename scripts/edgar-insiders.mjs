/**
 * Pull recent US Form 4 filings and score open-market purchase clusters.
 *
 * Heavy work stays here (roadmap A3) — never in the 10 ms Worker.
 *
 * Usage:
 *   node scripts/edgar-insiders.mjs
 *   node scripts/edgar-insiders.mjs --days 45 --max-filings 250
 *
 * Writes packages/api/data/insiders-us.json and a web copy for Scout.
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = join(root, "packages/api/data/scout-universe-seed.json");
const outPath = join(root, "packages/api/data/insiders-us.json");
const outPathWeb = join(
  root,
  "packages/web/src/features/markets/data/insiders-us.json",
);

const UA = "WealthOS contact@example.com";

const args = process.argv.slice(2);
function argNum(name, fallback) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const n = Number(args[i + 1]);
  return Number.isFinite(n) ? n : fallback;
}
const days = argNum("--days", 45);
const maxFilings = argNum("--max-filings", 280);
const dryRun = args.includes("--dry-run");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": UA,
          Accept: "application/json, text/html, application/xml, text/xml, */*",
        },
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`${url} → HTTP ${res.status} ${body.slice(0, 100)}`);
      }
      return res.text();
    } catch (err) {
      lastErr = err;
      await sleep(400 * (i + 1));
    }
  }
  throw lastErr;
}

async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}

function isoDaysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function padCik(cik) {
  return String(cik).replace(/\D/g, "").padStart(10, "0");
}

function isUsScoutSymbol(sym) {
  if (!sym || typeof sym !== "string") return false;
  if (sym.includes(".") || sym.includes("-")) return false;
  return /^[A-Z][A-Z0-9]{0,5}$/.test(sym);
}

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}>([^<]*)</${name}>`, "i"));
  return m ? m[1].trim() : "";
}

function allTags(xml, name) {
  return [...xml.matchAll(new RegExp(`<${name}>([^<]*)</${name}>`, "gi"))].map(
    (m) => m[1].trim(),
  );
}

function pickForm4XmlHref(indexHtml) {
  const hrefs = [...indexHtml.matchAll(/href="([^"]+\.xml)"/gi)].map((m) =>
    m[1].replace(/&amp;/g, "&"),
  );
  const bare = hrefs
    .map((h) => {
      const i = h.indexOf("/Archives/");
      return i >= 0 ? h.slice(i) : h;
    })
    .filter((h) => !/\/xslF345/i.test(h));
  const preferred =
    bare.find((h) => /ownership\.xml$/i.test(h)) ??
    bare.find((h) => /form4\.xml$/i.test(h)) ??
    bare.find((h) => /doc4\.xml$/i.test(h)) ??
    bare[0];
  if (!preferred) return null;
  return preferred.startsWith("http")
    ? preferred
    : `https://www.sec.gov${preferred}`;
}

/**
 * Open-market buy codes commonly used on Form 4.
 * P = open market/private purchase; also count M when paired with P elsewhere
 * is too noisy — stick to P.
 */
function purchaseCount(xml) {
  const codes = allTags(xml, "transactionCode");
  return codes.filter((c) => c.toUpperCase() === "P").length;
}

function saleCount(xml) {
  const codes = allTags(xml, "transactionCode");
  return codes.filter((c) => c.toUpperCase() === "S").length;
}

async function searchSymbolForm4(symbol, start, end, size) {
  const u = new URL("https://efts.sec.gov/LATEST/search-index");
  u.searchParams.set("q", `"${symbol}"`);
  u.searchParams.set("forms", "4");
  u.searchParams.set("dateRange", "custom");
  u.searchParams.set("startdt", start);
  u.searchParams.set("enddt", end);
  u.searchParams.set("from", "0");
  u.searchParams.set("size", String(size));
  return fetchJson(u.toString());
}

async function main() {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const scoutUs = new Set(
    seed.map((e) => String(e.symbol ?? "").toUpperCase()).filter(isUsScoutSymbol),
  );
  const priority = seed
    .filter(
      (e) =>
        isUsScoutSymbol(e.symbol) && (e.sets ?? []).includes("sp500"),
    )
    .map((e) => String(e.symbol).toUpperCase());
  const symbolCap = Math.min(argNum("--symbols", 55), priority.length);
  const perSymbol = Math.min(argNum("--per-symbol", 4), 8);
  const start = isoDaysAgo(days);
  const end = new Date().toISOString().slice(0, 10);
  console.log(
    `Per-symbol Form 4: ${symbolCap} S&P names × ≤${perSymbol} filings; window ${start} → ${end}`,
  );
  if (dryRun) return;

  /** @type {Array<{ adsh: string; fileDate: string; ciks: string[]; hintSymbol: string }>} */
  const hits = [];

  // Seed with the rare open-market purchase filings (transaction footnote text).
  try {
    const omp = new URL("https://efts.sec.gov/LATEST/search-index");
    omp.searchParams.set("q", "Open Market or Private Purchase");
    omp.searchParams.set("forms", "4");
    omp.searchParams.set("dateRange", "custom");
    omp.searchParams.set("startdt", start);
    omp.searchParams.set("enddt", end);
    omp.searchParams.set("from", "0");
    omp.searchParams.set("size", "100");
    const page = await fetchJson(omp.toString());
    for (const h of page.hits?.hits ?? []) {
      const s = h._source ?? {};
      hits.push({
        adsh: s.adsh,
        fileDate: s.file_date,
        ciks: (s.ciks ?? []).map(padCik),
        hintSymbol: "",
      });
    }
    console.log(`  open-market seed hits: ${page.hits?.hits?.length ?? 0}`);
    await sleep(250);
  } catch (err) {
    console.warn(`  open-market seed failed: ${err.message}`);
  }

  for (let i = 0; i < symbolCap; i++) {
    const sym = priority[i];
    try {
      const page = await searchSymbolForm4(sym, start, end, perSymbol);
      const batch = page.hits?.hits ?? [];
      for (const h of batch) {
        const s = h._source ?? {};
        hits.push({
          adsh: s.adsh,
          fileDate: s.file_date,
          ciks: (s.ciks ?? []).map(padCik),
          hintSymbol: sym,
        });
      }
      if ((i + 1) % 10 === 0) {
        console.log(`  searched ${i + 1}/${symbolCap} symbols · hits ${hits.length}`);
      }
    } catch (err) {
      console.warn(`  ${sym}: ${err.message}`);
    }
    await sleep(220);
    if (hits.length >= maxFilings) break;
  }
  console.log(`  queued ${hits.length} filings to parse`);

  /** symbol → aggregate */
  const bySym = new Map();
  let fetched = 0;
  let matched = 0;
  let skipped = 0;

  for (const hit of hits) {
    if (!hit.adsh || hit.ciks.length === 0) {
      skipped += 1;
      continue;
    }
    const accNd = hit.adsh.replace(/-/g, "");
    // Form 4 archive folders use the filing CIK (often the reporting owner),
    // not always the issuer — try each CIK on the hit.
    let xml = null;
    for (const cik of hit.ciks) {
      const cikNum = Number(cik);
      const indexUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNd}/${hit.adsh}-index.htm`;
      try {
        const indexHtml = await fetchText(indexUrl);
        await sleep(100);
        const xmlUrl = pickForm4XmlHref(indexHtml);
        if (!xmlUrl) continue;
        const body = await fetchText(xmlUrl);
        await sleep(100);
        if (!body.includes("<ownershipDocument") && !body.includes("transactionCode")) {
          continue;
        }
        xml = body;
        fetched += 1;
        break;
      } catch {
        // try next CIK
      }
    }
    if (!xml) {
      skipped += 1;
      continue;
    }

    const sym = (tag(xml, "issuerTradingSymbol") || hit.hintSymbol || "").toUpperCase();
    if (!sym || !scoutUs.has(sym)) {
      skipped += 1;
      continue;
    }
    matched += 1;
    const buys = purchaseCount(xml);
    const sells = saleCount(xml);
    const reporting = tag(xml, "rptOwnerName") || tag(xml, "rptOwnerCik") || "unknown";
    const cur = bySym.get(sym) ?? {
      symbol: sym,
      name: tag(xml, "issuerName") || sym,
      buyFilings: 0,
      saleFilings: 0,
      purchaseTxns: 0,
      saleTxns: 0,
      buyers: new Set(),
      lastFileDate: hit.fileDate,
    };
    if (buys > 0) {
      cur.buyFilings += 1;
      cur.purchaseTxns += buys;
      cur.buyers.add(reporting);
    }
    if (sells > 0) {
      cur.saleFilings += 1;
      cur.saleTxns += sells;
    }
    if (hit.fileDate && hit.fileDate > cur.lastFileDate) {
      cur.lastFileDate = hit.fileDate;
    }
    bySym.set(sym, cur);
  }

  const items = [...bySym.values()]
    .map((r) => {
      const buyerCount = r.buyers.size;
      const cluster = buyerCount >= 2 && r.purchaseTxns >= 2;
      const score = Math.min(
        1,
        0.25 * Math.min(buyerCount, 4) +
          0.15 * Math.min(r.purchaseTxns, 6) +
          (cluster ? 0.25 : 0) -
          0.05 * Math.min(r.saleFilings, 4),
      );
      return {
        symbol: r.symbol,
        name: r.name,
        buyerCount,
        purchaseTxns: r.purchaseTxns,
        saleFilings: r.saleFilings,
        cluster,
        score: Math.round(Math.max(0, score) * 1000) / 1000,
        lastFileDate: r.lastFileDate,
      };
    })
    .filter((r) => r.purchaseTxns > 0)
    .sort((a, b) => b.score - a.score || b.buyerCount - a.buyerCount);

  const out = {
    asOf: end,
    windowStart: start,
    windowDays: days,
    source: "sec-form4",
    filingsScanned: hits.length,
    form4Fetched: fetched,
    scoutMatched: matched,
    itemCount: items.length,
    clusterCount: items.filter((i) => i.cluster).length,
    items,
  };

  mkdirSync(dirname(outPathWeb), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(out)}\n`);
  writeFileSync(outPathWeb, `${JSON.stringify(out)}\n`);
  console.log(
    `Wrote ${outPath} (${items.length} names with buys; ${out.clusterCount} clusters)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
