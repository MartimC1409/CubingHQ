/**
 * Etiquetas de cache partilhadas pela app (leitura com "use cache") e pelo worker (que as
 * invalida depois de gravar). Mudar um nome aqui muda-o dos dois lados.
 */
export const CACHE_TAGS = {
  /** Tudo o que vem da base de dados (invalidação geral, ex.: depois de mudar o catálogo). */
  all: "dados",
  competitions: "competicoes",
  match: (slug: string) => `jogo:${slug}`,
  /** Lista de jogos de um dia (AAAA-MM-DD no fuso de quem vê). */
  day: (day: string) => `jogos:${day}`,
  competition: (slug: string) => `competicao:${slug}`,
  standings: (slug: string) => `classificacao:${slug}`,
  team: (slug: string) => `equipa:${slug}`,
  /**
   * Dados de uma época de uma competição (estatísticas por jogo de equipas e jogadores): só mudam
   * quando um jogo termina ou recebe estatísticas, por isso não se invalidam a cada minuto de jogo.
   */
  season: (slug: string) => `epoca:${slug}`,
} as const;

/** Fusos em que a app mostra datas (config/app.ts): o mesmo jogo pode cair em dias diferentes. */
export const TAG_TIME_ZONES = ["Europe/Lisbon", "Atlantic/Azores"] as const;
