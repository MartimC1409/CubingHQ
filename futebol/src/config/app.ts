/**
 * Configuração da marca. O nome «Relvado» é provisório: para mudar o nome da app
 * em todo o lado (títulos, manifesto da PWA, metadados, textos), muda só este ficheiro.
 */
export const APP = {
  name: "Relvado",
  shortName: "Relvado",
  tagline: "Futebol português de cima a baixo",
  description:
    "Resultados, estatísticas e notícias de futebol: da Liga dos Campeões à Liga Portugal e ao campeonato distrital.",
  locale: "pt-PT",
  /** Fuso horário por omissão para apresentar datas (os dados guardam-se sempre em UTC). */
  defaultTimeZone: "Europe/Lisbon",
  /** Fusos que o utilizador pode escolher no perfil. */
  timeZones: [
    { id: "Europe/Lisbon", label: "Portugal continental e Madeira" },
    { id: "Atlantic/Azores", label: "Açores" },
  ],
  /** Associação distrital com prioridade no futebol amador (ver docs/DECISOES.md). */
  priorityAssociation: "porto",
} as const;

export type AppTimeZone = (typeof APP.timeZones)[number]["id"];
