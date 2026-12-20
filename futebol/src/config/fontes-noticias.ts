/**
 * Fontes de notícias candidatas (secção 5.9). NADA aqui está verificado: o script
 * `npm run verificar-feeds` testa cada uma (existe, responde, é RSS/Atom válido, aceita
 * ETag/If-Modified-Since, traz excerto) e escreve o resultado em docs/FONTES-NOTICIAS.md.
 *
 * - `feedUrl`: endereço encontrado em diretórios de feeds (pista, não facto).
 * - `discoverFrom`: sem endereço conhecido; o script lê só as etiquetas
 *   <link rel="alternate" type="application/rss+xml"> da página inicial (autodescoberta RSS),
 *   nunca o conteúdo das notícias.
 * - `enabled`: só fica true depois de verificado o feed E os termos de utilização.
 * Guarda-se e mostra-se apenas título, fonte, hora, excerto do feed e link (nunca o artigo).
 */
export interface NewsSourceCandidate {
  slug: string;
  name: string;
  scope: "portugal" | "internacional";
  language: "pt" | "en" | "es" | "fr" | "de" | "it";
  homepage: string;
  feedUrl: string | null;
  discoverFrom: string | null;
  /** Onde se encontrou a pista do endereço. */
  hint: string;
  /** Página de termos a ler antes de ativar (por confirmar). */
  termsUrl: string | null;
  /** Fonte de rumores: as notícias levam a etiqueta «Rumor». */
  rumor: boolean;
  enabled: boolean;
}

export const NEWS_SOURCE_CANDIDATES: NewsSourceCandidate[] = [
  { slug: "rtp-desporto", name: "RTP Desporto", scope: "portugal", language: "pt", homepage: "https://www.rtp.pt/noticias/desporto", feedUrl: "https://www.rtp.pt/noticias/rss/desporto", discoverFrom: null, hint: "diretório Feeder (pesquisa de 20/12/2026)", termsUrl: null, rumor: false, enabled: false },
  { slug: "a-bola", name: "A Bola", scope: "portugal", language: "pt", homepage: "https://www.abola.pt", feedUrl: "https://www.abola.pt/rss-articles.xml", discoverFrom: "https://www.abola.pt", hint: "diretório Feedspot; o site mudou em julho de 2025", termsUrl: "https://www.abola.pt/termos-e-condicoes", rumor: false, enabled: false },
  { slug: "record", name: "Record", scope: "portugal", language: "pt", homepage: "https://www.record.pt", feedUrl: null, discoverFrom: "https://www.record.pt", hint: "endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
  { slug: "o-jogo", name: "O Jogo", scope: "portugal", language: "pt", homepage: "https://www.ojogo.pt", feedUrl: null, discoverFrom: "https://www.ojogo.pt", hint: "endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
  { slug: "maisfutebol", name: "Maisfutebol", scope: "portugal", language: "pt", homepage: "https://maisfutebol.iol.pt", feedUrl: null, discoverFrom: "https://maisfutebol.iol.pt", hint: "o site anuncia RSS no cabeçalho; endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
  { slug: "observador", name: "Observador", scope: "portugal", language: "pt", homepage: "https://observador.pt", feedUrl: null, discoverFrom: "https://observador.pt", hint: "endereço desconhecido (feed geral, filtrar desporto)", termsUrl: null, rumor: false, enabled: false },
  { slug: "bbc-futebol", name: "BBC Sport", scope: "internacional", language: "en", homepage: "https://www.bbc.com/sport/football", feedUrl: "https://feeds.bbci.co.uk/sport/football/rss.xml", discoverFrom: null, hint: "vários diretórios de feeds", termsUrl: null, rumor: false, enabled: false },
  { slug: "guardian-futebol", name: "The Guardian", scope: "internacional", language: "en", homepage: "https://www.theguardian.com/football", feedUrl: "https://www.theguardian.com/football/rss", discoverFrom: null, hint: "diretórios Feedspot e Feeder", termsUrl: null, rumor: false, enabled: false },
  { slug: "marca", name: "Marca", scope: "internacional", language: "es", homepage: "https://www.marca.com", feedUrl: null, discoverFrom: "https://www.marca.com", hint: "endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
  { slug: "kicker", name: "kicker", scope: "internacional", language: "de", homepage: "https://www.kicker.de", feedUrl: null, discoverFrom: "https://www.kicker.de", hint: "endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
  { slug: "lequipe", name: "L'Équipe", scope: "internacional", language: "fr", homepage: "https://www.lequipe.fr", feedUrl: null, discoverFrom: "https://www.lequipe.fr", hint: "endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
  { slug: "gazzetta", name: "La Gazzetta dello Sport", scope: "internacional", language: "it", homepage: "https://www.gazzetta.it", feedUrl: null, discoverFrom: "https://www.gazzetta.it", hint: "endereço desconhecido", termsUrl: null, rumor: false, enabled: false },
];
