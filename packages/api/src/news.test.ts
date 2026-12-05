import { describe, expect, it } from "vitest";
import { parseGoogleNewsRss } from "./news";

describe("parseGoogleNewsRss", () => {
  it("parses titles and links from RSS items", () => {
    const xml = `<?xml version="1.0"?>
<rss><channel>
<item>
<title><![CDATA[Example Co rises on earnings]]></title>
<link>https://example.com/a</link>
<pubDate>Wed, 03 Sep 2026 10:00:00 GMT</pubDate>
</item>
<item>
<title>Example Co faces probe</title>
<link>https://example.com/b</link>
</item>
</channel></rss>`;
    const items = parseGoogleNewsRss(xml);
    expect(items).toHaveLength(2);
    expect(items[0]?.title).toBe("Example Co rises on earnings");
    expect(items[0]?.url).toBe("https://example.com/a");
    expect(items[1]?.title).toBe("Example Co faces probe");
  });

  it("stops after eight items", () => {
    const itemsXml = Array.from(
      { length: 12 },
      (_, i) =>
        `<item><title>T${i}</title><link>https://example.com/${i}</link></item>`,
    ).join("");
    const items = parseGoogleNewsRss(
      `<rss><channel>${itemsXml}</channel></rss>`,
    );
    expect(items).toHaveLength(8);
  });
});
