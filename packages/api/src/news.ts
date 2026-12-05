/**
 * Company news headlines — Yahoo RSS first (same egress path as quotes),
 * Google News RSS fallback. Bodies are capped for Worker CPU.
 */

export type NewsItem = {
  title: string;
  url: string;
  publishedAt: string;
};

const NEWS_TTL_SEC = 3600;
/** Keep XML under free-tier CPU — Google feeds can exceed 100 KB. */
const NEWS_BODY_MAX_BYTES = 48_000;
const NEWS_ITEM_CAP = 8;

export async function fetchNewsForSymbol(
  symbol: string,
): Promise<NewsItem[]> {
  const sym = symbol.trim().toUpperCase();
  const yahoo = await tryYahooRss(sym);
  if (yahoo.length > 0) return yahoo;
  const google = await tryGoogleRss(sym);
  if (google.length > 0) return google;
  throw new Error("News feed unavailable");
}

async function tryYahooRss(symbol: string): Promise<NewsItem[]> {
  const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`;
  return fetchAndParseRss(url);
}

async function tryGoogleRss(symbol: string): Promise<NewsItem[]> {
  const q = encodeURIComponent(`${symbol} stock`);
  const url = `https://news.google.com/rss/search?q=${q}&hl=en-GB&gl=GB&ceid=GB:en`;
  return fetchAndParseRss(url);
}

async function fetchAndParseRss(feedUrl: string): Promise<NewsItem[]> {
  let res: Response;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8_000);
    try {
      res = await fetch(feedUrl, {
        headers: {
          "User-Agent": "wealth-os/1.0 (household news digest)",
          Accept: "application/rss+xml, application/xml, text/xml, */*",
        },
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return [];
  }
  if (!res.ok) return [];
  const xml = await readBodyCapped(res, NEWS_BODY_MAX_BYTES);
  if (!xml || !xml.includes("<item")) return [];
  return parseGoogleNewsRss(xml).slice(0, NEWS_ITEM_CAP);
}

async function readBodyCapped(
  res: Response,
  maxBytes: number,
): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    const text = await res.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  }
  const decoder = new TextDecoder();
  let out = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    out += decoder.decode(value, { stream: true });
    if (size >= maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      break;
    }
  }
  out += decoder.decode();
  return out;
}

export function parseGoogleNewsRss(xml: string): NewsItem[] {
  const items: NewsItem[] = [];
  const chunks = xml.split("<item>");
  for (const chunk of chunks.slice(1)) {
    const title = extractTag(chunk, "title");
    const link = extractTag(chunk, "link");
    const pubDate = extractTag(chunk, "pubDate");
    if (!title || !link) continue;
    items.push({
      title: decodeEntities(title),
      url: link.trim(),
      publishedAt: pubDate
        ? new Date(pubDate).toISOString()
        : new Date().toISOString(),
    });
    if (items.length >= NEWS_ITEM_CAP) break;
  }
  return items;
}

function extractTag(chunk: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = chunk.match(re);
  if (!m?.[1]) return null;
  return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export { NEWS_TTL_SEC, NEWS_BODY_MAX_BYTES, NEWS_ITEM_CAP };
