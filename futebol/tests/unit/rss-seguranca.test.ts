import { describe, expect, it } from "vitest";
import { assertSafeUrl, discoverFeedLinks, isPrivateAddress, UnsafeUrlError } from "@/lib/fetch-seguro";
import { htmlToText, parseFeed, truncateWords } from "@/lib/rss";

describe("defesa contra SSRF na leitura de feeds (secção 8.9)", () => {
  it("recusa endereços internos, locais e de documentação", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "224.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "151.101.1.1", "2a00:1450:4003:80e::200e"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("recusa protocolos, portas, credenciais e nomes internos", () => {
    expect(() => assertSafeUrl("file:///etc/passwd")).toThrow(UnsafeUrlError);
    expect(() => assertSafeUrl("http://169.254.169.254/latest")).toThrow(UnsafeUrlError);
    expect(() => assertSafeUrl("https://exemplo.pt:8443/rss")).toThrow(UnsafeUrlError);
    expect(() => assertSafeUrl("https://user:pass@exemplo.pt/rss")).toThrow(UnsafeUrlError);
    expect(() => assertSafeUrl("http://localhost/rss")).toThrow(UnsafeUrlError);
    expect(() => assertSafeUrl("http://[::1]/rss")).toThrow(UnsafeUrlError);
    expect(assertSafeUrl("https://exemplo.pt/rss").hostname).toBe("exemplo.pt");
  });

  it("autodescoberta lê só as etiquetas <link rel=alternate> de RSS/Atom", () => {
    const html = `<html><head>
      <link rel="stylesheet" href="/a.css">
      <link rel="alternate" type="application/rss+xml" title="Últimas" href="/rss/ultimas.xml">
      <link type="application/atom+xml" rel="alternate" href="https://outro.pt/atom">
      <link rel="alternate" hreflang="en" href="/en">
    </head></html>`;
    expect(discoverFeedLinks(html, "https://jornal.pt/")).toEqual(["https://jornal.pt/rss/ultimas.xml", "https://outro.pt/atom"]);
  });
});

describe("leitura de feeds (secção 5.9)", () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel><title>Jornal Inventado</title>
    <item><title>Golo &amp; vitória no último minuto</title><link>https://jornal.pt/a/1</link>
      <pubDate>Sun, 20 Dec 2026 15:04:00 GMT</pubDate>
      <description><![CDATA[<p>O <b>Ventania</b> ganhou.</p><script>alert(1)</script><img src="x.jpg">]]></description>
      <category>Futebol</category><guid>a-1</guid></item>
    <item><title>Ligação perigosa</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;

  it("RSS 2.0: só título, link, hora, excerto em texto simples e categorias", () => {
    const feed = parseFeed(rss);
    expect(feed.format).toBe("rss");
    expect(feed.items).toHaveLength(1);
    expect(feed.items[0]).toEqual({
      title: "Golo & vitória no último minuto",
      link: "https://jornal.pt/a/1",
      publishedAt: "2026-12-20T15:04:00.000Z",
      excerpt: "O Ventania ganhou.",
      categories: ["Futebol"],
      guid: "a-1",
    });
  });

  it("Atom com link alternativo e resumo", () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>
      <entry><title type="html">Notícia</title><link rel="self" href="https://x.pt/self"/><link rel="alternate" href="https://x.pt/n/2"/>
      <updated>2026-12-20T10:00:00Z</updated><summary>Resumo curto</summary><id>tag:x,2</id></entry></feed>`;
    const feed = parseFeed(atom);
    expect(feed.items[0]).toMatchObject({ title: "Notícia", link: "https://x.pt/n/2", excerpt: "Resumo curto", publishedAt: "2026-12-20T10:00:00.000Z" });
  });

  it("excertos longos são cortados numa palavra e o HTML é removido", () => {
    expect(htmlToText("<div>a&nbsp;b &#233; &#xE7;</div>")).toBe("a b é ç");
    const long = "palavra ".repeat(100).trim();
    const cut = truncateWords(long, 50);
    expect(cut.length).toBeLessThanOrEqual(51);
    expect(cut.endsWith("…")).toBe(true);
  });

  it("documento que não é feed dá erro", () => {
    expect(() => parseFeed("<html><body>x</body></html>")).toThrow();
  });
});
