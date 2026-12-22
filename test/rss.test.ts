import { describe, expect, it } from "vitest";
import { parseFeed } from "../src/rss";

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>T</title>
<item><title>Brand &amp; Creator launch</title><link>https://ex.com/a?utm_source=rss</link><pubDate>Mon, 07 Dec 2026 13:51:49 +0000</pubDate>
<description>Short</description><content:encoded><![CDATA[<p>Full <b>text</b> with <a href="https://www.tiktok.com/@b/video/1">video</a>.</p><script>x()</script>]]></content:encoded></item>
<item><title>No link</title></item></channel></rss>`;

const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
<entry><title>Atom entry</title><link rel="alternate" href="https://ex.com/b"/><updated>2026-12-06T10:00:00Z</updated><summary>Résumé &#233;crit</summary></entry></feed>`;

describe("lecture des flux", () => {
  it("lit un flux RSS 2.0 et préfère content:encoded", () => {
    const items = parseFeed(RSS);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Brand & Creator launch");
    expect(items[0].text).toBe("Full text with video .");
    expect(items[0].links).toEqual(["https://www.tiktok.com/@b/video/1"]);
    expect(items[0].published).toBe("2026-12-07T13:51:49.000Z");
  });
  it("lit un flux Atom", () => {
    const [e] = parseFeed(ATOM);
    expect(e.link).toBe("https://ex.com/b");
    expect(e.text).toBe("Résumé écrit");
  });
  it("tronque le texte pour limiter les tokens", () => {
    const long = RSS.replace("Full <b>text</b>", "x".repeat(5000));
    expect(parseFeed(long, 300)[0].text.length).toBeLessThanOrEqual(300);
  });
});
