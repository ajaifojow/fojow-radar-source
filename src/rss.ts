import { XMLParser } from "fast-xml-parser";
import type { FeedItem } from "./types";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
});

const arr = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

function str(x: unknown): string {
  if (x == null) return "";
  if (typeof x === "string" || typeof x === "number") return String(x);
  if (typeof x === "object" && "#text" in (x as Record<string, unknown>)) return String((x as Record<string, unknown>)["#text"]);
  return "";
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç" };

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, " \n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, e) => ENT[e.toLowerCase()] ?? m)
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export function hrefs(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) if (/^https?:\/\//i.test(m[1])) out.push(m[1]);
  return [...new Set(out)];
}

function iso(d: string): string | null {
  if (!d) return null;
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** Lit un flux RSS 2.0 ou Atom. maxChars limite le texte gardé par article (économie de tokens). */
export function parseFeed(xml: string, maxChars = 2200): FeedItem[] {
  const doc = parser.parse(xml);
  const items: FeedItem[] = [];

  for (const it of arr(doc?.rss?.channel?.item ?? doc?.["rdf:RDF"]?.item)) {
    const html = str(it["content:encoded"]) || str(it.description);
    items.push({
      title: htmlToText(str(it.title)),
      link: str(it.link) || str(it.guid),
      published: iso(str(it.pubDate) || str(it["dc:date"])),
      text: htmlToText(html).slice(0, maxChars),
      links: hrefs(html),
    });
  }

  for (const e of arr(doc?.feed?.entry)) {
    const links = arr(e.link) as Array<Record<string, string>>;
    const alt = links.find(l => !l["@rel"] || l["@rel"] === "alternate") ?? links[0];
    const html = str(e.content) || str(e.summary);
    items.push({
      title: htmlToText(str(e.title)),
      link: alt?.["@href"] ?? "",
      published: iso(str(e.published) || str(e.updated)),
      text: htmlToText(html).slice(0, maxChars),
      links: hrefs(html),
    });
  }

  return items.filter(i => i.title && /^https?:\/\//.test(i.link));
}
