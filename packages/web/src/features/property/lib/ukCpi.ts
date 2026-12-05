/**
 * UK CPI index for real-terms property returns.
 *
 * Primary: Bank of England Interactive Database CSV (series used for UK CPI
 * history where available). Fallbacks: ONS-style annual embed so the toggle
 * works offline / when CORS blocks live fetch.
 *
 * Index levels only — ratios matter; absolute base year is arbitrary.
 */

import type { CpiIndexPoint } from "@investment-tracker/core";

const CACHE_KEY = "wealth-os-uk-cpi-v1";

/** What the household reads. The series itself is unchanged. */
export function householdCpiSource(live: boolean): string {
  return live
    ? "the Bank of England price index"
    : "yearly UK price averages";
}
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type UkCpiBundle = {
  series: CpiIndexPoint[];
  source: string;
  fetchedAt: string;
  live: boolean;
};

/**
 * Sparse annual UK CPI index (approx, 2015≈100 style rebased to ~100 in 2015).
 * Enough for multi-year property real-terms; live fetch replaces when possible.
 * Sources: ONS CPI composite (illustrative annual averages).
 */
const EMBEDDED_ANNUAL: Array<[number, number]> = [
  [1990, 56.3],
  [1995, 66.8],
  [2000, 74.2],
  [2005, 82.1],
  [2008, 89.0],
  [2009, 90.8],
  [2010, 93.4],
  [2011, 97.5],
  [2012, 100.0],
  [2013, 102.5],
  [2014, 104.0],
  [2015, 104.0],
  [2016, 104.8],
  [2017, 107.6],
  [2018, 110.2],
  [2019, 112.1],
  [2020, 112.7],
  [2021, 115.5],
  [2022, 126.0],
  [2023, 134.1],
  [2024, 137.5],
  [2025, 140.2],
  [2026, 142.0],
];

function embeddedSeries(): CpiIndexPoint[] {
  return EMBEDDED_ANNUAL.map(([y, index]) => ({
    date: `${y}-06`,
    index,
  }));
}

function readCache(): UkCpiBundle | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as UkCpiBundle & { cachedAt?: string };
    const at = Date.parse(j.fetchedAt || j.cachedAt || "");
    if (!Number.isFinite(at) || Date.now() - at > CACHE_MAX_AGE_MS) return null;
    if (!Array.isArray(j.series) || j.series.length < 5) return null;
    return j;
  } catch {
    return null;
  }
}

function writeCache(bundle: UkCpiBundle) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(bundle));
  } catch {
    /* quota */
  }
}

/** Parse BoE "fromshowcolumns" CSV (Date, series columns). */
function parseBoeCsv(text: string): CpiIndexPoint[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const out: CpiIndexPoint[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(",");
    if (parts.length < 2) continue;
    const dateRaw = parts[0].replace(/"/g, "").trim();
    const valRaw = parts[parts.length - 1].replace(/"/g, "").trim();
    const index = Number(valRaw);
    if (!Number.isFinite(index) || index <= 0) continue;
    // BoE dates often DD/MM/YYYY
    let date = dateRaw;
    const m = dateRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) {
      date = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
    out.push({ date, index });
  }
  return out;
}

/**
 * Try BoE IADB CSV for a UK price-index style series.
 * Series code may change; failures fall through to embed.
 */
async function fetchBoeCpi(): Promise<CpiIndexPoint[] | null> {
  // Production CSP allows same-origin connections only; the live site never
  // talks to third parties from the browser, so use the embedded series there.
  if (!import.meta.env.DEV) return null;
  // CPI (ONS) is published via BoE database under various codes over time.
  // IUDZIZQ has been used for CPI index in some BoE extracts; if empty, null.
  const codes = ["IUDZIZQ", "IUDMNZQ"];
  for (const code of codes) {
    try {
      const url =
        "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp" +
        `?csv.x=yes&Datefrom=01/Jan/1988&Dateto=01/Jan/2030&SeriesCodes=${code}` +
        "&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N";
      const res = await fetch(url, {
        headers: { Accept: "text/csv,text/plain,*/*" },
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (text.length < 40 || /error|not found/i.test(text.slice(0, 200))) {
        continue;
      }
      const series = parseBoeCsv(text);
      if (series.length >= 12) return series;
    } catch {
      /* CORS or network — try next */
    }
  }
  return null;
}

/**
 * Load UK CPI index series (cache → live BoE → embedded annual).
 */
function withHouseholdSource(bundle: UkCpiBundle): UkCpiBundle {
  return { ...bundle, source: householdCpiSource(bundle.live) };
}

export async function loadUkCpiSeries(): Promise<UkCpiBundle> {
  const cached = typeof localStorage !== "undefined" ? readCache() : null;
  if (cached) return withHouseholdSource(cached);

  const live = await fetchBoeCpi();
  if (live && live.length >= 12) {
    const bundle: UkCpiBundle = {
      series: live,
      source: householdCpiSource(true),
      fetchedAt: new Date().toISOString(),
      live: true,
    };
    if (typeof localStorage !== "undefined") writeCache(bundle);
    return bundle;
  }

  const bundle: UkCpiBundle = {
    series: embeddedSeries(),
    source: householdCpiSource(false),
    fetchedAt: new Date().toISOString(),
    live: false,
  };
  if (typeof localStorage !== "undefined") writeCache(bundle);
  return bundle;
}

/** Synchronous embed for first paint / tests. */
export function embeddedUkCpiSeries(): CpiIndexPoint[] {
  return embeddedSeries();
}
