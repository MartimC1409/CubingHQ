import type { CompetitionType, CoverageLevel, Scope } from "@/domain/types";

/**
 * Catálogo das competições pretendidas (secção 4).
 *
 * Aqui NÃO há identificadores dos fornecedores nem formatos fixos (número de equipas,
 * séries, subidas e descidas): os IDs obtêm-se dos fornecedores (auditoria e ingestão)
 * e guardam-se na tabela external_ids; os formatos vêm dos dados de cada época.
 *
 * - `fdCode`: código documentado na tabela de consulta da football-data.org v4
 *   (só as 12 competições do plano gratuito). Serve de pista; o ID numérico vem da API.
 * - `hl`: pistas para encontrar a liga na Highlightly (país ISO 3166 e nomes possíveis).
 * - `expectedCoverage`: hipótese da secção 3.3. O nível real vem da auditoria.
 * - `minors`: competição de formação — só resultados e classificações de equipas (secção 11).
 *
 * Os nomes evitam marcas de patrocinadores (a Liga Portugal tem patrocinador de apostas,
 * e o produto não faz publicidade a casas de apostas — secção 10).
 */
export interface CompetitionCatalogEntry {
  slug: string;
  name: string;
  shortName: string;
  area: string;
  scope: Scope;
  type: CompetitionType;
  tier: number | null;
  gender: "m" | "f";
  ageGroup: "senior" | "sub23" | "sub21" | "sub19" | "sub17" | "formacao";
  minors: boolean;
  /** Grupo da ordem por omissão na página inicial (secção 4). */
  group: "portugal" | "uefa" | "top5" | "europa" | "mundo" | "fifa";
  expectedCoverage: CoverageLevel;
  fdCode: string | null;
  hl: { countryCode: string | null; names: string[] } | null;
}

const PT = { countryCode: "PT" } as const;

export const COMPETITION_CATALOG: CompetitionCatalogEntry[] = [
  // ——— Portugal (pilar 1) ———
  { slug: "liga-portugal", name: "Liga Portugal", shortName: "Liga Portugal", area: "PT", scope: "portugal", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "A", fdCode: "PPL", hl: { ...PT, names: ["primeira liga", "liga portugal"] } },
  { slug: "liga-portugal-2", name: "Liga Portugal 2", shortName: "Liga 2", area: "PT", scope: "portugal", type: "league", tier: 2, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "B", fdCode: null, hl: { ...PT, names: ["segunda liga", "liga portugal 2", "liga 2"] } },
  { slug: "liga-3", name: "Liga 3", shortName: "Liga 3", area: "PT", scope: "portugal", type: "league", tier: 3, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "C", fdCode: null, hl: { ...PT, names: ["liga 3"] } },
  { slug: "campeonato-de-portugal", name: "Campeonato de Portugal", shortName: "CdP", area: "PT", scope: "portugal", type: "league", tier: 4, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "C", fdCode: null, hl: { ...PT, names: ["campeonato de portugal"] } },
  { slug: "taca-de-portugal", name: "Taça de Portugal", shortName: "Taça de Portugal", area: "PT", scope: "portugal", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "B", fdCode: null, hl: { ...PT, names: ["taca de portugal"] } },
  { slug: "taca-da-liga", name: "Taça da Liga", shortName: "Taça da Liga", area: "PT", scope: "portugal", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "B", fdCode: null, hl: { ...PT, names: ["taca da liga", "league cup"] } },
  { slug: "supertaca", name: "Supertaça", shortName: "Supertaça", area: "PT", scope: "portugal", type: "supercup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "B", fdCode: null, hl: { ...PT, names: ["supertaca", "super cup"] } },
  { slug: "liga-feminina", name: "Liga feminina", shortName: "Liga fem.", area: "PT", scope: "portugal", type: "league", tier: 1, gender: "f", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "C", fdCode: null, hl: { ...PT, names: ["liga bpi", "women", "feminin"] } },
  { slug: "taca-de-portugal-feminina", name: "Taça de Portugal feminina", shortName: "Taça fem.", area: "PT", scope: "portugal", type: "cup", tier: null, gender: "f", ageGroup: "senior", minors: false, group: "portugal", expectedCoverage: "C", fdCode: null, hl: { ...PT, names: ["taca de portugal feminina", "women cup"] } },
  { slug: "liga-revelacao", name: "Liga Revelação (sub-23)", shortName: "Liga Revelação", area: "PT", scope: "portugal", type: "league", tier: null, gender: "m", ageGroup: "sub23", minors: false, group: "portugal", expectedCoverage: "C", fdCode: null, hl: { ...PT, names: ["revelacao", "u23"] } },
  { slug: "juniores-sub19", name: "Campeonato Nacional de Juniores (sub-19)", shortName: "Juniores", area: "PT", scope: "portugal", type: "league", tier: null, gender: "m", ageGroup: "sub19", minors: true, group: "portugal", expectedCoverage: "D", fdCode: null, hl: { ...PT, names: ["juniores", "u19"] } },

  // ——— UEFA ———
  { slug: "liga-dos-campeoes", name: "Liga dos Campeões", shortName: "Champions", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "A", fdCode: "CL", hl: { countryCode: null, names: ["champions league"] } },
  { slug: "liga-europa", name: "Liga Europa", shortName: "Liga Europa", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "A", fdCode: null, hl: { countryCode: null, names: ["europa league"] } },
  { slug: "liga-conferencia", name: "Liga Conferência", shortName: "Conferência", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["conference league"] } },
  { slug: "supertaca-europeia", name: "Supertaça Europeia", shortName: "Supertaça UEFA", area: "EU", scope: "internacional", type: "supercup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["uefa super cup"] } },
  { slug: "youth-league", name: "UEFA Youth League", shortName: "Youth League", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "sub19", minors: true, group: "uefa", expectedCoverage: "D", fdCode: null, hl: { countryCode: null, names: ["youth league"] } },
  { slug: "liga-dos-campeoes-feminina", name: "Liga dos Campeões feminina", shortName: "Champions fem.", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "f", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["women champions league", "uefa women"] } },
  { slug: "liga-das-nacoes", name: "Liga das Nações", shortName: "Liga das Nações", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["nations league"] } },
  { slug: "europeu", name: "Campeonato da Europa", shortName: "Europeu", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "A", fdCode: "EC", hl: { countryCode: null, names: ["euro championship", "european championship"] } },
  { slug: "europeu-qualificacao", name: "Qualificação para o Europeu", shortName: "Qualif. Europeu", area: "EU", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "uefa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["euro championship - qualification", "qualification"] } },

  // ——— Cinco principais ligas ———
  { slug: "premier-league", name: "Premier League", shortName: "Premier League", area: "GB-ENG", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "top5", expectedCoverage: "A", fdCode: "PL", hl: { countryCode: "GB", names: ["premier league"] } },
  { slug: "laliga", name: "LaLiga", shortName: "LaLiga", area: "ES", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "top5", expectedCoverage: "A", fdCode: "PD", hl: { countryCode: "ES", names: ["la liga", "laliga", "primera division"] } },
  { slug: "serie-a", name: "Serie A", shortName: "Serie A", area: "IT", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "top5", expectedCoverage: "A", fdCode: "SA", hl: { countryCode: "IT", names: ["serie a"] } },
  { slug: "bundesliga", name: "Bundesliga", shortName: "Bundesliga", area: "DE", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "top5", expectedCoverage: "A", fdCode: "BL1", hl: { countryCode: "DE", names: ["bundesliga"] } },
  { slug: "ligue-1", name: "Ligue 1", shortName: "Ligue 1", area: "FR", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "top5", expectedCoverage: "A", fdCode: "FL1", hl: { countryCode: "FR", names: ["ligue 1"] } },

  // ——— Outras ligas europeias ———
  { slug: "championship", name: "Championship", shortName: "Championship", area: "GB-ENG", scope: "internacional", type: "league", tier: 2, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: "ELC", hl: { countryCode: "GB", names: ["championship"] } },
  { slug: "laliga-2", name: "LaLiga 2", shortName: "LaLiga 2", area: "ES", scope: "internacional", type: "league", tier: 2, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "ES", names: ["segunda division", "laliga2", "la liga 2"] } },
  { slug: "eredivisie", name: "Eredivisie", shortName: "Eredivisie", area: "NL", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: "DED", hl: { countryCode: "NL", names: ["eredivisie"] } },
  { slug: "liga-belga", name: "Liga belga", shortName: "Bélgica", area: "BE", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "BE", names: ["pro league", "jupiler", "first division a"] } },
  { slug: "liga-turca", name: "Liga turca", shortName: "Turquia", area: "TR", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "TR", names: ["super lig"] } },
  { slug: "liga-escocesa", name: "Liga escocesa", shortName: "Escócia", area: "GB-SCT", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "GB", names: ["premiership"] } },
  { slug: "liga-grega", name: "Liga grega", shortName: "Grécia", area: "GR", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "GR", names: ["super league"] } },
  { slug: "taca-de-inglaterra", name: "Taça de Inglaterra", shortName: "FA Cup", area: "GB-ENG", scope: "internacional", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "GB", names: ["fa cup"] } },
  { slug: "taca-do-rei", name: "Taça do Rei", shortName: "Taça do Rei", area: "ES", scope: "internacional", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "ES", names: ["copa del rey"] } },
  { slug: "taca-de-italia", name: "Taça de Itália", shortName: "Taça de Itália", area: "IT", scope: "internacional", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "IT", names: ["coppa italia"] } },
  { slug: "taca-da-alemanha", name: "Taça da Alemanha", shortName: "Taça da Alemanha", area: "DE", scope: "internacional", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "DE", names: ["dfb pokal", "pokal"] } },
  { slug: "taca-de-franca", name: "Taça de França", shortName: "Taça de França", area: "FR", scope: "internacional", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "europa", expectedCoverage: "B", fdCode: null, hl: { countryCode: "FR", names: ["coupe de france"] } },

  // ——— Resto do mundo ———
  { slug: "brasileirao", name: "Brasileirão Série A", shortName: "Brasileirão", area: "BR", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: "BSA", hl: { countryCode: "BR", names: ["serie a"] } },
  { slug: "taca-do-brasil", name: "Taça do Brasil", shortName: "Copa do Brasil", area: "BR", scope: "internacional", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: null, hl: { countryCode: "BR", names: ["copa do brasil"] } },
  { slug: "liga-argentina", name: "Liga argentina", shortName: "Argentina", area: "AR", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: null, hl: { countryCode: "AR", names: ["liga profesional", "primera division"] } },
  { slug: "mls", name: "MLS", shortName: "MLS", area: "US", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: null, hl: { countryCode: "US", names: ["major league soccer", "mls"] } },
  { slug: "liga-saudita", name: "Liga saudita", shortName: "Arábia Saudita", area: "SA", scope: "internacional", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: null, hl: { countryCode: "SA", names: ["pro league"] } },
  { slug: "libertadores", name: "Taça Libertadores", shortName: "Libertadores", area: "SAM", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["libertadores"] } },
  { slug: "sul-americana", name: "Taça Sul-Americana", shortName: "Sul-Americana", area: "SAM", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "mundo", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["sudamericana"] } },

  // ——— FIFA e seleções ———
  { slug: "mundial", name: "Campeonato do Mundo", shortName: "Mundial", area: "WORLD", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "fifa", expectedCoverage: "A", fdCode: "WC", hl: { countryCode: null, names: ["world cup"] } },
  { slug: "mundial-qualificacao", name: "Qualificação para o Mundial", shortName: "Qualif. Mundial", area: "WORLD", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "fifa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["world cup - qualification"] } },
  { slug: "mundial-de-clubes", name: "Mundial de Clubes", shortName: "Mundial de Clubes", area: "WORLD", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "fifa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["club world cup"] } },
  { slug: "copa-america", name: "Copa América", shortName: "Copa América", area: "SAM", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "fifa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["copa america"] } },
  { slug: "can", name: "Taça das Nações Africanas", shortName: "CAN", area: "AF", scope: "internacional", type: "league_cup", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "fifa", expectedCoverage: "B", fdCode: null, hl: { countryCode: null, names: ["africa cup of nations"] } },
  { slug: "amigaveis-selecoes", name: "Amigáveis de seleções", shortName: "Amigáveis", area: "WORLD", scope: "internacional", type: "friendly", tier: null, gender: "m", ageGroup: "senior", minors: false, group: "fifa", expectedCoverage: "C", fdCode: null, hl: { countryCode: null, names: ["friendlies"] } },
];

/** Seleções a acompanhar (os jogos delas aparecem nas competições acima). */
export const NATIONAL_TEAMS = [
  { slug: "portugal", name: "Portugal", ageGroup: "senior", gender: "m" },
  { slug: "portugal-sub21", name: "Portugal sub-21", ageGroup: "sub21", gender: "m" },
  { slug: "portugal-feminina", name: "Portugal (feminina)", ageGroup: "senior", gender: "f" },
] as const;

const GROUP_ORDER: Record<CompetitionCatalogEntry["group"], number> = {
  portugal: 0,
  uefa: 1,
  top5: 2,
  europa: 3,
  mundo: 4,
  fifa: 5,
};

/**
 * Ordem por omissão (secção 4): favoritos do utilizador primeiro, depois Portugal por escalão,
 * UEFA, as cinco principais ligas e o resto. Dentro de cada grupo mantém a ordem do catálogo.
 */
export function defaultCompetitionOrder(slugs: readonly string[], favorites: ReadonlySet<string> = new Set()): string[] {
  const index = new Map(COMPETITION_CATALOG.map((c, i) => [c.slug, i]));
  const groupOf = (slug: string) => {
    const entry = COMPETITION_CATALOG.find((c) => c.slug === slug);
    return entry ? GROUP_ORDER[entry.group] : 10;
  };
  return [...slugs].sort((a, b) => {
    const fa = favorites.has(a) ? 0 : 1;
    const fb = favorites.has(b) ? 0 : 1;
    return fa - fb || groupOf(a) - groupOf(b) || (index.get(a) ?? 999) - (index.get(b) ?? 999) || a.localeCompare(b, "pt");
  });
}

/** As 22 associações distritais e regionais (secção 3.4). As divisões ficam para o backoffice. */
export const ASSOCIATIONS = [
  { slug: "algarve", name: "Associação de Futebol do Algarve", shortName: "AF Algarve", region: "continente" },
  { slug: "angra-do-heroismo", name: "Associação de Futebol de Angra do Heroísmo", shortName: "AF Angra do Heroísmo", region: "acores" },
  { slug: "aveiro", name: "Associação de Futebol de Aveiro", shortName: "AF Aveiro", region: "continente" },
  { slug: "beja", name: "Associação de Futebol de Beja", shortName: "AF Beja", region: "continente" },
  { slug: "braga", name: "Associação de Futebol de Braga", shortName: "AF Braga", region: "continente" },
  { slug: "braganca", name: "Associação de Futebol de Bragança", shortName: "AF Bragança", region: "continente" },
  { slug: "castelo-branco", name: "Associação de Futebol de Castelo Branco", shortName: "AF Castelo Branco", region: "continente" },
  { slug: "coimbra", name: "Associação de Futebol de Coimbra", shortName: "AF Coimbra", region: "continente" },
  { slug: "evora", name: "Associação de Futebol de Évora", shortName: "AF Évora", region: "continente" },
  { slug: "guarda", name: "Associação de Futebol da Guarda", shortName: "AF Guarda", region: "continente" },
  { slug: "horta", name: "Associação de Futebol da Horta", shortName: "AF Horta", region: "acores" },
  { slug: "leiria", name: "Associação de Futebol de Leiria", shortName: "AF Leiria", region: "continente" },
  { slug: "lisboa", name: "Associação de Futebol de Lisboa", shortName: "AF Lisboa", region: "continente" },
  { slug: "madeira", name: "Associação de Futebol da Madeira", shortName: "AF Madeira", region: "madeira" },
  { slug: "ponta-delgada", name: "Associação de Futebol de Ponta Delgada", shortName: "AF Ponta Delgada", region: "acores" },
  { slug: "portalegre", name: "Associação de Futebol de Portalegre", shortName: "AF Portalegre", region: "continente" },
  { slug: "porto", name: "Associação de Futebol do Porto", shortName: "AF Porto", region: "continente" },
  { slug: "santarem", name: "Associação de Futebol de Santarém", shortName: "AF Santarém", region: "continente" },
  { slug: "setubal", name: "Associação de Futebol de Setúbal", shortName: "AF Setúbal", region: "continente" },
  { slug: "viana-do-castelo", name: "Associação de Futebol de Viana do Castelo", shortName: "AF Viana do Castelo", region: "continente" },
  { slug: "vila-real", name: "Associação de Futebol de Vila Real", shortName: "AF Vila Real", region: "continente" },
  { slug: "viseu", name: "Associação de Futebol de Viseu", shortName: "AF Viseu", region: "continente" },
] as const;
