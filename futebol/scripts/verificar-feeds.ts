/**
 * Verifica as fontes de notícias candidatas (secção 5.9) → docs/FONTES-NOTICIAS.md
 *   npm run verificar-feeds
 * Para cada fonte: encontra o feed (endereço conhecido ou autodescoberta na página inicial),
 * confirma que responde e é RSS/Atom válido, se traz excerto e hora, e se aceita pedidos
 * condicionais (ETag / If-Modified-Since → 304), necessários para a recolha a cada 5 min.
 * Os termos de utilização NÃO se verificam automaticamente: ficam por ler, fonte a fonte.
 */
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { NEWS_SOURCE_CANDIDATES, type NewsSourceCandidate } from "../src/config/fontes-noticias";
import { discoverFeedLinks, safeFetchText } from "../src/lib/fetch-seguro";
import { parseFeed } from "../src/lib/rss";

interface FeedCheck {
  source: NewsSourceCandidate;
  feedUrl: string | null;
  how: "conhecido" | "autodescoberta" | "nenhum";
  ok: boolean;
  status: number | null;
  format: string | null;
  items: number;
  withDate: number;
  withExcerpt: number;
  conditional: "sim (304)" | "não" | "sem cabeçalhos" | "—";
  newest: string | null;
  error: string | null;
}

const root = resolve(import.meta.dirname, "..");

async function check(source: NewsSourceCandidate): Promise<FeedCheck> {
  const base: FeedCheck = { source, feedUrl: source.feedUrl, how: source.feedUrl ? "conhecido" : "nenhum", ok: false, status: null, format: null, items: 0, withDate: 0, withExcerpt: 0, conditional: "—", newest: null, error: null };
  try {
    let feedUrl = source.feedUrl;
    if (!feedUrl && source.discoverFrom) {
      const page = await safeFetchText(source.discoverFrom, { maxBytes: 1_500_000 });
      const links = discoverFeedLinks(page.body, page.url);
      feedUrl = links[0] ?? null;
      base.how = feedUrl ? "autodescoberta" : "nenhum";
      if (!feedUrl) return { ...base, error: `A página inicial (${page.status}) não anuncia nenhum feed RSS/Atom.` };
    }
    if (!feedUrl) return { ...base, error: "Sem endereço de feed." };
    base.feedUrl = feedUrl;
    const res = await safeFetchText(feedUrl);
    base.status = res.status;
    if (res.status !== 200) return { ...base, error: `Respondeu ${res.status}.` };
    const feed = parseFeed(res.body);
    const dates = feed.items.map((i) => i.publishedAt).filter((d): d is string => !!d).sort();
    const result: FeedCheck = {
      ...base,
      ok: feed.items.length > 0,
      format: feed.format,
      items: feed.items.length,
      withDate: dates.length,
      withExcerpt: feed.items.filter((i) => i.excerpt).length,
      newest: dates.at(-1) ?? null,
      error: feed.items.length ? null : "Feed sem notícias válidas.",
    };
    const etag = res.headers.etag;
    const lastModified = res.headers["last-modified"];
    if (!etag && !lastModified) return { ...result, conditional: "sem cabeçalhos" };
    const again = await safeFetchText(feedUrl, { headers: { ...(etag ? { "If-None-Match": etag } : {}), ...(lastModified ? { "If-Modified-Since": lastModified } : {}) } });
    return { ...result, conditional: again.notModified ? "sim (304)" : "não" };
  } catch (error) {
    const cause = error instanceof Error ? (error.cause instanceof Error ? `${error.message} (${error.cause.message})` : error.message) : String(error);
    return { ...base, error: cause };
  }
}

const results: FeedCheck[] = [];
for (const source of NEWS_SOURCE_CANDIDATES) {
  const r = await check(source);
  results.push(r);
  console.log(`${source.name}: ${r.ok ? `ok, ${r.items} notícias (${r.format})` : `falhou — ${r.error}`}`);
}

const now = new Date();
const when = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(now);
const working = results.filter((r) => r.ok);
const offline = results.every((r) => !r.ok && r.error && /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ECONNRESET|getaddrinfo|Sem resposta/i.test(r.error));
const cell = (s: string) => s.replace(/\|/g, "\\|");
const lines: string[] = [];
const w = (s = "") => lines.push(s);
w("# Fontes de notícias");
w();
w(`> Gerado por \`npm run verificar-feeds\` em ${when} (hora de Lisboa). Os termos de utilização são verificados à mão (coluna «Termos»).`);
w();
if (offline) {
  w("## Estado: verificação por fazer");
  w();
  w("Esta execução não teve acesso à internet (todas as ligações falharam na resolução de nomes ou na ligação). **Nenhuma fonte está confirmada.** Corre `npm run verificar-feeds` num computador com internet, ou o workflow «Verificar feeds» no GitHub, e volta a gerar este ficheiro.");
  w();
}
w("## Regras de utilização (secção 5.9)");
w();
w("- Guarda-se e mostra-se só: **título, fonte, hora, excerto curto que o próprio feed dá e link para o original**. Nunca o artigo completo, nunca a fotografia alojada por nós.");
w("- Recolha a cada 5 minutos com `ETag` e `If-Modified-Since`; feeds sem estes cabeçalhos recolhem-se a cada 15 minutos.");
w("- O HTML dos excertos é convertido em texto simples (sem etiquetas nem scripts) antes de guardar.");
w("- Leitura com defesa contra SSRF: só http/https, sem IPs internos, com limite de tamanho e tempo (`src/lib/fetch-seguro.ts`).");
w("- Uma fonte só se ativa (`enabled: true` em `src/config/fontes-noticias.ts`) depois de o feed funcionar **e** de os termos permitirem mostrar título, excerto e link numa app de terceiros. Na dúvida, fica desligada.");
w("- Notícias de fontes de rumores levam a etiqueta «Rumor».");
w();
w("## Resultado");
w();
w("| Fonte | Âmbito | Feed | Como foi encontrado | Funciona | Notícias | Com hora | Com excerto | Pedido condicional | Termos |");
w("|---|---|---|---|---|---|---|---|---|---|");
for (const r of results) {
  const feed = r.feedUrl ? `\`${r.feedUrl}\`` : "—";
  const works = r.ok ? "sim" : `não: ${cell(r.error ?? "?")}`;
  w(`| ${r.source.name} | ${r.source.scope} | ${feed} | ${r.how} (${cell(r.source.hint)}) | ${works} | ${r.items || "—"} | ${r.withDate || "—"} | ${r.withExcerpt || "—"} | ${r.conditional} | por ler${r.source.termsUrl ? ` (${r.source.termsUrl})` : ""} |`);
}
w();
w(`Fontes a funcionar nesta execução: ${working.length} de ${results.length}.`);
w();
w("## Termos: o que confirmar em cada fonte antes de ativar");
w();
w("1. Se o feed pode ser usado por uma aplicação de terceiros (alguns jornais limitam o RSS a leitores pessoais).");
w("2. Se é permitido mostrar o excerto do feed, ou só o título e o link.");
w("3. Se é obrigatória alguma atribuição (nome, logótipo) e de que forma.");
w("4. Se o uso comercial (publicidade na app) muda as condições.");
w();
w("Respostas a registar aqui, com a data e o link para a página de termos lida.");
w();
writeFileSync(join(root, "docs", "FONTES-NOTICIAS.md"), `${lines.join("\n")}\n`);
console.log(`Escrito docs/FONTES-NOTICIAS.md (${working.length}/${results.length} a funcionar).`);
