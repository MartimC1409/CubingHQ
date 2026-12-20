import { XMLParser } from "fast-xml-parser";

/**
 * Leitura de feeds RSS 2.0, RSS 1.0 (RDF) e Atom. Devolve só o que a app pode guardar
 * (secção 5.9): título, link, hora e um excerto curto em texto simples (HTML removido).
 */

export interface FeedItem {
  title: string;
  link: string;
  publishedAt: string | null;
  excerpt: string | null;
  categories: string[];
  guid: string | null;
}

export interface ParsedFeed {
  format: "rss" | "atom" | "rdf";
  title: string | null;
  items: FeedItem[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  isArray: (name) => ["item", "entry", "link", "category"].includes(name),
});

type Node = unknown;

function text(v: Node): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) return text((v as Record<string, unknown>)["#text"]);
  return "";
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** HTML → texto simples: remove etiquetas, scripts e estilos; descodifica entidades comuns. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e.startsWith("#x") || e.startsWith("#X")) return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function truncateWords(value: string, max = 280): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:–-]+$/, "")}…`;
}

function safeLink(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isoDate(raw: string): string | null {
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function atomLink(links: Node): string {
  const list = Array.isArray(links) ? links : [links];
  const pickRel = (rel: string | undefined) =>
    list.find((l) => l && typeof l === "object" && ((l as Record<string, string>)["@_rel"] ?? "alternate") === (rel ?? "alternate"));
  const chosen = pickRel("alternate") ?? list[0];
  if (chosen && typeof chosen === "object") return (chosen as Record<string, string>)["@_href"] ?? text(chosen);
  return text(chosen);
}

export function parseFeed(xml: string, excerptMax = 280): ParsedFeed {
  const doc = parser.parse(xml) as Record<string, Node>;
  const make = (raw: { title: string; link: string; date: string; summary: string; categories: Node; guid: string }): FeedItem | null => {
    const link = safeLink(raw.link);
    const title = htmlToText(raw.title);
    if (!link || !title) return null;
    const summary = htmlToText(raw.summary);
    const cats = (Array.isArray(raw.categories) ? raw.categories : raw.categories ? [raw.categories] : [])
      .map((c) => (c && typeof c === "object" && "@_term" in (c as object) ? String((c as Record<string, string>)["@_term"]) : text(c)))
      .filter(Boolean);
    return { title, link, publishedAt: isoDate(raw.date), excerpt: summary ? truncateWords(summary, excerptMax) : null, categories: cats, guid: raw.guid || null };
  };

  const rss = doc.rss as Record<string, Node> | undefined;
  if (rss) {
    const channel = (rss.channel ?? {}) as Record<string, Node>;
    const items = (Array.isArray(channel.item) ? channel.item : []) as Record<string, Node>[];
    return {
      format: "rss",
      title: text(channel.title) || null,
      items: items
        .map((i) => make({ title: text(i.title), link: text(i.link), date: text(i.pubDate) || text(i["dc:date"]), summary: text(i.description), categories: i.category, guid: text(i.guid) }))
        .filter((x): x is FeedItem => x !== null),
    };
  }
  const feed = doc.feed as Record<string, Node> | undefined;
  if (feed) {
    const entries = (Array.isArray(feed.entry) ? feed.entry : []) as Record<string, Node>[];
    return {
      format: "atom",
      title: text(feed.title) || null,
      items: entries
        .map((e) => make({ title: text(e.title), link: atomLink(e.link), date: text(e.published) || text(e.updated), summary: text(e.summary) || text(e.content), categories: e.category, guid: text(e.id) }))
        .filter((x): x is FeedItem => x !== null),
    };
  }
  const rdf = doc["rdf:RDF"] as Record<string, Node> | undefined;
  if (rdf) {
    const items = (Array.isArray(rdf.item) ? rdf.item : []) as Record<string, Node>[];
    return {
      format: "rdf",
      title: text((rdf.channel as Record<string, Node> | undefined)?.title) || null,
      items: items
        .map((i) => make({ title: text(i.title), link: text(i.link), date: text(i["dc:date"]), summary: text(i.description), categories: i["dc:subject"], guid: text(i["@_rdf:about"]) }))
        .filter((x): x is FeedItem => x !== null),
    };
  }
  throw new Error("O documento não é RSS nem Atom");
}
