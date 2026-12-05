/**
 * SEC reads for the desktop Scout job. Never import this from the Worker.
 * Polite delay, contact User-Agent. Parses Form 4 open-market buys and 13F holdings.
 */

const UA = "WealthOS contact@example.com";

export const MANAGERS = [
  { id: "berkshire", code: "BRK", label: "Berkshire", cik: "0001067983" },
  { id: "ark", code: "ARK", label: "ARK", cik: "0001697748" },
  { id: "baillie-gifford", code: "BG", label: "Baillie Gifford", cik: "0001088875" },
];

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchText(url, tries = 4) {
  let lastErr = new Error(`failed ${url}`);
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": UA,
          Accept: "application/json, text/html, application/xml, text/xml, */*",
        },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 429) {
        await sleep(800 * (i + 1));
        lastErr = new Error(`${url} → HTTP 429`);
        continue;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`${url} → HTTP ${res.status} ${body.slice(0, 80)}`);
      }
      return await res.text();
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      await sleep(300 * (i + 1));
    }
  }
  throw lastErr;
}

export async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}

export function padCik(cik) {
  return String(cik).replace(/\D/g, "").padStart(10, "0");
}

export function isUsScoutSymbol(sym) {
  if (!sym || typeof sym !== "string") return false;
  if (sym.includes(".") || sym.includes("-")) return false;
  return /^[A-Z][A-Z0-9]{0,5}$/.test(sym);
}

function tag(block, name) {
  const m = block.match(
    new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`, "i"),
  );
  return m ? decodeXml(m[1].trim()) : "";
}

function decodeXml(s) {
  return String(s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function parseForm4Xml(xml) {
  if (!xml || typeof xml !== "string") return null;
  const symbol = tag(xml, "issuerTradingSymbol").toUpperCase();
  const issuerCikRaw = tag(xml, "issuerCik");
  const issuerCik = issuerCikRaw ? padCik(issuerCikRaw) : "";
  const owner = tag(xml, "rptOwnerName") || tag(xml, "rptOwnerCik") || "";
  const blocks = [
    ...xml.matchAll(
      /<(?:\w+:)?(?:nonDerivativeTransaction|derivativeTransaction)\b[^>]*>[\s\S]*?<\/(?:\w+:)?(?:nonDerivativeTransaction|derivativeTransaction)>/gi,
    ),
  ].map((m) => m[0]);
  let purchases = 0;
  const dates = [];
  const chunks = blocks.length > 0 ? blocks : [xml];
  for (const chunk of chunks) {
    const code = tag(chunk, "transactionCode").toUpperCase();
    if (code !== "P") continue;
    purchases += 1;
    const dated = chunk.match(
      /<(?:\w+:)?transactionDate>[\s\S]*?<(?:\w+:)?value>([^<]*)<\/(?:\w+:)?value>/i,
    );
    if (dated?.[1]) dates.push(dated[1].trim().slice(0, 10));
  }
  if (!symbol || purchases < 1) return null;
  return { symbol, issuerCik, owner: owner || "unknown", purchases, dates };
}

export function pickForm4XmlHref(indexHtml) {
  const hrefs = [...String(indexHtml).matchAll(/href="([^"]+\.xml)"/gi)].map((m) =>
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
  return preferred.startsWith("http") ? preferred : `https://www.sec.gov${preferred}`;
}

/**
 * @param {{ adsh?: string, ciks?: string[], sleepMs?: number, throttle?: () => Promise<void> }} hit
 *   `throttle` paces every request when reads run in parallel; without it each
 *   request is followed by `sleepMs`.
 */
export async function fetchForm4Xml(hit) {
  const adsh = hit.adsh;
  if (!adsh) return null;
  const pace = hit.throttle ?? null;
  const before = async () => {
    if (pace) await pace();
  };
  const after = async (ms) => {
    if (!pace) await sleep(hit.sleepMs ?? ms);
  };
  const accNd = adsh.replace(/-/g, "");
  const fromAccession = padCik(adsh.split("-")[0] ?? "");
  const ciks = [...new Set([...(hit.ciks ?? []).map(padCik), fromAccession])].filter(
    (cik) => cik !== "0000000000",
  );
  // Full-text search names the document itself: one request when it is there.
  if (hit.file && /\.xml$/i.test(hit.file) && ciks.length > 0) {
    const named = `https://www.sec.gov/Archives/edgar/data/${Number(ciks[0])}/${accNd}/${hit.file}`;
    try {
      await before();
      const body = await fetchText(named, 2);
      await after(80);
      if (body.includes("transactionCode") || body.includes("ownershipDocument")) return body;
    } catch {
      /* fall back to the guesses and the index below */
    }
  }
  for (const cik of ciks) {
    for (const name of ["form4.xml", "ownership.xml", "doc4.xml"]) {
      const direct = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accNd}/${name}`;
      try {
        await before();
        const res = await fetch(direct, {
          headers: { "User-Agent": UA, Accept: "application/xml, text/xml, */*" },
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) continue;
        const body = await res.text();
        await after(80);
        if (body.includes("transactionCode") || body.includes("ownershipDocument")) return body;
      } catch {
        /* try the next filename */
      }
    }
    const indexUrl = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accNd}/${adsh}-index.htm`;
    try {
      await before();
      const indexHtml = await fetchText(indexUrl);
      await after(120);
      const xmlUrl = pickForm4XmlHref(indexHtml);
      if (!xmlUrl) continue;
      await before();
      const body = await fetchText(xmlUrl);
      await after(120);
      if (!body.includes("transactionCode") && !body.includes("ownershipDocument")) {
        continue;
      }
      return body;
    } catch {
      /* try the next CIK on the hit */
    }
  }
  return null;
}

/**
 * Collapse parsed open-market filings to one row per symbol.
 * Amendments that repeat the same owner and transaction dates are ignored.
 * @param {Array<{ symbol: string, owner: string, purchases: number, dates: string[], fileDate: string, accession?: string }>} filings
 */
export function aggregateOpenMarketBuys(filings) {
  /** @type {Map<string, { symbol: string, buyers: Set<string>, purchaseCount: number, lastFileDate: string }>} */
  const bySym = new Map();
  const seen = new Set();
  for (const filing of filings) {
    const symbol = String(filing.symbol ?? "").toUpperCase();
    const owner = String(filing.owner ?? "").trim() || "unknown";
    const fileDate = String(filing.fileDate ?? "").slice(0, 10);
    const purchases = Number(filing.purchases);
    if (!symbol || !(purchases > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(fileDate)) continue;
    const dates = [...(filing.dates ?? [])].filter(Boolean).sort().join(",");
    const key = `${symbol}|${owner}|${dates || filing.accession || fileDate}|${purchases}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cur = bySym.get(symbol) ?? {
      symbol,
      buyers: new Set(),
      purchaseCount: 0,
      lastFileDate: fileDate,
    };
    cur.buyers.add(owner);
    cur.purchaseCount += purchases;
    if (fileDate > cur.lastFileDate) cur.lastFileDate = fileDate;
    bySym.set(symbol, cur);
  }
  return [...bySym.values()].map((row) => ({
    symbol: row.symbol,
    lastFileDate: row.lastFileDate,
    buyerCount: row.buyers.size,
    purchaseCount: row.purchaseCount,
  }));
}

export function normName(s) {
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

export function buildNameIndex(seed) {
  const byName = new Map();
  for (const row of seed) {
    const sym = String(row.symbol ?? "").trim().toUpperCase();
    if (!sym || sym.includes(".") || sym.includes("-")) continue;
    const key = normName(row.name ?? "");
    if (!key) continue;
    if (!byName.has(key)) byName.set(key, sym);
  }
  return byName;
}

export function resolveSymbol(issuerName, nameIndex) {
  const key = normName(issuerName);
  if (!key) return null;
  if (ALIASES.has(key)) return ALIASES.get(key) ?? null;
  if (nameIndex.has(key)) return nameIndex.get(key) ?? null;
  return null;
}

export function parseInfoTable(xml, nameIndex) {
  const blocks = [
    ...String(xml).matchAll(/<(?:\w+:)?infoTable\b[^>]*>[\s\S]*?<\/(?:\w+:)?infoTable>/gi),
  ].map((m) => m[0]);
  /** @type {Map<string, { name: string, cusip: string, value: number, shares: number }>} */
  const byCusip = new Map();
  for (const block of blocks) {
    const cusip = tag(block, "cusip").toUpperCase();
    const name = tag(block, "nameOfIssuer");
    const value = Number(tag(block, "value") || 0);
    const shares = Number(tag(block, "sshPrnamt") || 0);
    if (!cusip || !(value > 0)) continue;
    const cur = byCusip.get(cusip) ?? { name, cusip, value: 0, shares: 0 };
    cur.value += value;
    cur.shares += shares;
    if (!cur.name && name) cur.name = name;
    byCusip.set(cusip, cur);
  }
  const positions = [...byCusip.values()];
  const total = positions.reduce((sum, p) => sum + p.value, 0);
  return positions.map((p) => ({
    cusip: p.cusip,
    name: p.name,
    symbol: resolveSymbol(p.name, nameIndex),
    weight: total > 0 ? p.value / total : Number.NaN,
  }));
}

function pickInfoTableHref(indexHtml) {
  const hrefs = [...String(indexHtml).matchAll(/href="([^"]+\.xml)"/gi)].map((m) =>
    m[1].replace(/&amp;/g, "&"),
  );
  const bare = hrefs
    .map((h) => {
      const i = h.indexOf("/Archives/");
      return i >= 0 ? h.slice(i) : h;
    })
    .filter((h) => !/\/xslForm13F_/i.test(h))
    .filter((h) => !/primary_doc\.xml$/i.test(h));
  const preferred =
    bare.find((h) => /infotable|form13f|information/i.test(h)) ?? bare[0];
  if (!preferred) return null;
  return preferred.startsWith("http") ? preferred : `https://www.sec.gov${preferred}`;
}

export function list13fFilings(submissions, count) {
  const recent = submissions?.filings?.recent;
  if (!recent?.form) return [];
  /** @type {Map<string, { accession: string, period: string, filed: string }>} */
  const byPeriod = new Map();
  for (let i = 0; i < recent.form.length; i++) {
    const form = recent.form[i];
    if (form !== "13F-HR" && form !== "13F-HR/A") continue;
    const period = recent.reportDate[i];
    if (!period || byPeriod.has(period)) continue;
    // Recent filings are newest first, so the first row for a period is the
    // latest amendment. A late amendment of an older quarter must not crowd
    // out the quarter that actually came before the newest filing.
    byPeriod.set(period, {
      accession: recent.accessionNumber[i],
      period,
      filed: recent.filingDate[i],
    });
  }
  return [...byPeriod.values()]
    .sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0))
    .slice(0, count);
}

export async function pull13fFiling(manager, filing, nameIndex, sleepMs = 150) {
  const cikNum = Number(padCik(manager.cik));
  const accNd = filing.accession.replace(/-/g, "");
  const indexUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNd}/${filing.accession}-index.htm`;
  const indexHtml = await fetchText(indexUrl);
  await sleep(sleepMs);
  const tableUrl = pickInfoTableHref(indexHtml);
  if (!tableUrl) throw new Error(`No info table for ${manager.label} ${filing.accession}`);
  const xml = await fetchText(tableUrl);
  await sleep(sleepMs);
  const holdings = parseInfoTable(xml, nameIndex);
  return {
    accession: filing.accession,
    filed: filing.filed,
    period: filing.period,
    holdings,
  };
}

export async function pullManager13fs(manager, nameIndex, count, sleepMs = 150) {
  const sub = await fetchJson(
    `https://data.sec.gov/submissions/CIK${padCik(manager.cik)}.json`,
  );
  await sleep(sleepMs);
  const filings = list13fFilings(sub, count);
  const out = [];
  for (const filing of filings) {
    const row = await pull13fFiling(manager, filing, nameIndex, sleepMs);
    out.push(row);
  }
  return out;
}

/**
 * Page the last `window` of Form 4 hits and keep those whose CIK is a universe issuer.
 * @param {{ start: string, end: string, universeCiks: Set<string>, sleepMs?: number, maxPages?: number }} opts
 */
export async function searchForm4Hits(opts) {
  const sleepMs = opts.sleepMs ?? 150;
  const maxPages = opts.maxPages ?? 80;
  const hits = [];
  let total = Infinity;
  for (let page = 0; page < maxPages && page * 100 < total; page++) {
    const u = new URL("https://efts.sec.gov/LATEST/search-index");
    u.searchParams.set("forms", "4");
    u.searchParams.set("dateRange", "custom");
    u.searchParams.set("startdt", opts.start);
    u.searchParams.set("enddt", opts.end);
    u.searchParams.set("from", String(page * 100));
    u.searchParams.set("size", "100");
    const body = await fetchJson(u.toString());
    await sleep(sleepMs);
    const batch = body?.hits?.hits ?? [];
    const reported = body?.hits?.total?.value;
    if (Number.isFinite(reported)) total = reported;
    if (batch.length === 0) break;
    for (const hit of batch) {
      const source = hit?._source ?? {};
      const ciks = (source.ciks ?? []).map(padCik);
      if (!ciks.some((cik) => opts.universeCiks.has(cik))) continue;
      const id = String(hit?._id ?? "");
      const file = id.includes(":") ? id.slice(id.indexOf(":") + 1) : "";
      hits.push({
        adsh: source.adsh,
        fileDate: source.file_date,
        ciks,
        form: source.form,
        file,
      });
    }
    if (batch.length < 100) break;
  }
  return hits;
}

export function tickerCikMap(tickersJson) {
  /** @type {Map<string, string>} */
  const byTicker = new Map();
  const rows = tickersJson && typeof tickersJson === "object" ? Object.values(tickersJson) : [];
  for (const row of rows) {
    const ticker = String(row?.ticker ?? "").trim().toUpperCase();
    const cik = padCik(row?.cik_str ?? "");
    if (!ticker || cik === "0000000000") continue;
    if (!byTicker.has(ticker)) byTicker.set(ticker, cik);
  }
  return byTicker;
}

export async function loadCompanyTickers() {
  return fetchJson("https://www.sec.gov/files/company_tickers.json");
}
