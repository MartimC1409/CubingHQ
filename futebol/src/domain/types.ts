/**
 * Modelo de domínio: a única forma dos dados que a interface conhece.
 *
 * Regras que este ficheiro materializa:
 * - Cada dado tem origem e hora (Provenance), que a interface mostra.
 * - Estatísticas desconhecidas são `null`, nunca `0`.
 * - Datas guardam-se em UTC (ISO 8601); a apresentação converte para o fuso do utilizador.
 * - Os tipos dos fornecedores nunca chegam aqui: cada adaptador converte para estes tipos.
 */

export type SourceId =
  | "football-data.org"
  | "highlightly"
  | "api-football"
  | "comunidade"
  | "clube"
  | "manual"
  | "demo";

export interface Provenance {
  source: SourceId;
  /** Hora (UTC) a que a fonte diz ter atualizado o dado, quando a fonte a indica. */
  sourceUpdatedAt: string | null;
  /** Hora (UTC) a que o nosso sistema recebeu o dado. */
  fetchedAt: string;
}

/** Nível de cobertura de uma competição numa época (secção 3.3). */
export type CoverageLevel = "A" | "B" | "C" | "D";

/** Âmbito usado no filtro da página de jogos. */
export type Scope = "portugal" | "distrital" | "internacional";

export type CompetitionType = "league" | "cup" | "league_cup" | "supercup" | "friendly";

export interface CompetitionRef {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  /** Código ISO 3166-1 alfa-2, ou "EU"/"WORLD"/"SA" para competições continentais. */
  area: string;
  scope: Scope;
  coverage: CoverageLevel;
}

export interface Competition extends CompetitionRef {
  type: CompetitionType;
  /** Escalão no país (1 = primeiro). Nulo em taças e competições internacionais. */
  tier: number | null;
  gender: "m" | "f";
  ageGroup: "senior" | "sub23" | "sub21" | "sub19" | "sub17" | "formacao";
  /** Associação distrital/regional, só no futebol amador. */
  associationSlug: string | null;
  /** Ligação para a página oficial (associação, liga, federação), abre fora da app. */
  officialUrl: string | null;
  sortOrder: number;
  currentSeasonId: string | null;
  provenance: Provenance;
}

export interface Association {
  slug: string;
  name: string;
  shortName: string;
  region: "continente" | "acores" | "madeira";
  officialUrl: string | null;
}

export interface TeamColors {
  primary: string;
  secondary: string;
}

export interface TeamRef {
  id: string;
  slug: string;
  name: string;
  /** Nome curto para ecrãs pequenos; nunca pode ser ambíguo (ex.: «Vitória SC» e «Vitória FC»). */
  shortName: string;
  /** Sigla de três letras, quando a fonte a fornece. */
  tla: string | null;
  colors: TeamColors | null;
}

export interface Team extends TeamRef {
  country: string | null;
  city: string | null;
  founded: number | null;
  venue: string | null;
  coach: string | null;
  /** Equipa B, sub-23, etc. — ajuda a distinguir clubes com nomes parecidos. */
  isReserve: boolean;
  provenance: Provenance;
}

/**
 * Estados de um jogo (secção 5.2). A lista cobre os 13 estados pedidos e mais três
 * que os fornecedores usam: «pausa» (antes ou durante o prolongamento), «abandonado»
 * e «atribuído» (decidido na secretaria).
 */
export type MatchStatus =
  | "scheduled" // por começar
  | "time_tbd" // hora por definir
  | "first_half" // 1.ª parte
  | "half_time" // intervalo
  | "second_half" // 2.ª parte
  | "in_progress" // a decorrer (a fonte não diz em que parte)
  | "extra_time" // prolongamento
  | "break" // pausa (antes do prolongamento ou entre as suas partes)
  | "penalties" // desempate por penáltis a decorrer
  | "finished" // terminado
  | "postponed" // adiado
  | "suspended" // suspenso (retoma do ponto onde parou)
  | "interrupted" // interrompido
  | "abandoned" // abandonado
  | "cancelled" // cancelado
  | "walkover" // falta de comparência
  | "awarded" // atribuído / decidido na secretaria
  | "unknown";

export interface Score {
  home: number;
  away: number;
}

export type Side = "home" | "away";

/** Como terminou um jogo terminado. */
export type DecidedBy = "regular" | "extra_time" | "penalties" | "awarded" | "walkover";

export type TrustStatus =
  | "nao_confirmado"
  | "confirmado_comunidade"
  | "confirmado_clube"
  | "em_disputa"
  | "oficial";

export interface Match {
  id: string;
  slug: string;
  competition: CompetitionRef;
  seasonId: string | null;
  seasonLabel: string | null;
  stage: string | null;
  group: string | null;
  /** Nome da jornada ou eliminatória tal como a fonte o dá («Jornada 15», «Meias-finais»). */
  round: string | null;
  matchday: number | null;
  /** Início em UTC. Nulo quando ainda não há data. */
  kickoff: string | null;
  /** Falso quando só se conhece o dia (hora por definir). */
  kickoffTimeKnown: boolean;
  status: MatchStatus;
  /** Minuto de jogo, só quando a fonte o fornece. */
  minute: number | null;
  addedTime: number | null;
  home: TeamRef;
  away: TeamRef;
  /** Golos do jogo, incluindo prolongamento e EXCLUINDO o desempate por penáltis. */
  score: Score | null;
  halfTime: Score | null;
  /** Resultado do desempate por penáltis (não soma ao resultado do jogo). */
  penalties: Score | null;
  decidedBy: DecidedBy | null;
  winner: Side | "draw" | null;
  /** Resultado agregado numa eliminatória a duas mãos, quando a fonte o dá ou o calculamos. */
  aggregate: Score | null;
  leg: number | null;
  redCards: { home: number; away: number } | null;
  venue: string | null;
  referee: string | null;
  attendance: number | null;
  tvChannels: string[] | null;
  coverage: CoverageLevel;
  /** Só no futebol amador: estado de confiança do resultado (secção 3.4). */
  trust: TrustStatus | null;
  /** Nota curta a mostrar no jogo (ex.: «Decidido na secretaria», «Retomado a 12/1»). */
  note: string | null;
  provenance: Provenance;
  /** Versão monotónica: uma atualização mais antiga nunca substitui uma mais nova. */
  version: number;
}

export interface PlayerRef {
  id: string;
  slug: string | null;
  name: string;
  /** Nome curto para o campo (ex.: «J. Silva»). */
  shortName: string | null;
}

export type Foot = "esquerdo" | "direito" | "ambos";

/**
 * Identidade de um jogador. Campos ausentes escondem-se na interface. Nunca há data de
 * nascimento, foto ou rating de menores inseridos pela comunidade (secção 11).
 */
export interface Player extends PlayerRef {
  /** AAAA-MM-DD, só com base legal confirmada. */
  birthDate: string | null;
  nationality: string | null;
  position: PositionGroup | null;
  heightCm: number | null;
  foot: Foot | null;
  /** Só fotos com direitos de utilização; sem isso mostra-se uma silhueta. */
  photoUrl: string | null;
  provenance: Provenance;
}

export type MatchEventType =
  | "goal"
  | "own_goal"
  | "penalty_goal"
  | "penalty_missed"
  | "yellow_card"
  | "second_yellow"
  | "red_card"
  | "substitution"
  | "var"
  | "goal_disallowed"
  | "shootout_scored"
  | "shootout_missed";

export interface MatchEvent {
  id: string;
  type: MatchEventType;
  side: Side;
  minute: number | null;
  addedTime: number | null;
  period: "1H" | "2H" | "ET" | "PEN" | null;
  player: PlayerRef | null;
  /** Assistência num golo; jogador que sai numa substituição fica em `playerOut`. */
  assist: PlayerRef | null;
  playerOut: PlayerRef | null;
  /** Texto curto vindo da fonte (ex.: «Golo anulado — fora de jogo»). */
  detail: string | null;
  /** Evento anulado (ex.: golo anulado pelo VAR depois de registado). */
  cancelled: boolean;
  provenance: Provenance;
}

export type PositionGroup = "G" | "D" | "M" | "A";

export interface Rating {
  value: number;
  /** Nunca se misturam os dois tipos de rating na mesma média ou tabela (secção 6.1). */
  kind: "fornecedor" | "proprio";
  source: SourceId;
  /** Versão da fórmula, quando é o nosso rating. */
  formulaVersion: string | null;
}

export interface LineupPlayer {
  player: PlayerRef;
  number: number | null;
  position: PositionGroup | null;
  /** Posição no esquema, «linha:coluna» (linha 1 = guarda-redes). */
  grid: string | null;
  captain: boolean;
  rating: Rating | null;
  goals: number | null;
  yellowCards: number | null;
  redCards: number | null;
  subbedInAt: number | null;
  subbedOutAt: number | null;
}

export interface Absence {
  player: PlayerRef;
  reason: "lesao" | "castigo" | "duvida" | "outro";
  detail: string | null;
}

export interface Lineup {
  side: Side;
  /** «provável» antes de confirmado pela fonte; «confirmado» quando oficial. */
  status: "provavel" | "confirmado";
  formation: string | null;
  starters: LineupPlayer[];
  substitutes: LineupPlayer[];
  coach: string | null;
  absences: Absence[];
  provenance: Provenance;
}

/** Métricas de equipa num jogo. Valores desconhecidos são null. */
export type TeamStatKey =
  | "possession"
  | "xg"
  | "shots_total"
  | "shots_on_target"
  | "shots_off_target"
  | "shots_blocked"
  | "big_chances"
  | "corners"
  | "offsides"
  | "passes_total"
  | "passes_accurate"
  | "pass_accuracy"
  | "crosses"
  | "duels_won"
  | "aerials_won"
  | "dribbles_success"
  | "tackles"
  | "interceptions"
  | "clearances"
  | "saves"
  | "fouls"
  | "yellow_cards"
  | "red_cards";

export type StatPeriod = "total" | "1H" | "2H";

export interface TeamMatchStats {
  period: StatPeriod;
  home: Partial<Record<TeamStatKey, number | null>>;
  away: Partial<Record<TeamStatKey, number | null>>;
  provenance: Provenance;
}

export type PlayerStatKey =
  | "minutes"
  | "goals"
  | "assists"
  | "shots_total"
  | "shots_on_target"
  | "key_passes"
  | "passes_total"
  | "passes_accurate"
  | "dribbles_attempted"
  | "dribbles_success"
  | "tackles"
  | "interceptions"
  | "blocks"
  | "duels_total"
  | "duels_won"
  | "fouls_committed"
  | "fouls_drawn"
  | "yellow_cards"
  | "red_cards"
  | "saves"
  | "goals_conceded"
  | "penalties_saved";

export interface PlayerMatchStats {
  player: PlayerRef;
  side: Side;
  position: PositionGroup | null;
  rating: Rating | null;
  stats: Partial<Record<PlayerStatKey, number | null>>;
}

export interface Shot {
  side: Side;
  player: PlayerRef | null;
  minute: number | null;
  /** Coordenadas normalizadas 0–100 (0 = linha de golo própria). */
  x: number;
  y: number;
  xg: number | null;
  outcome: "goal" | "on_target" | "off_target" | "blocked" | "post";
}

export interface MatchDetail {
  match: Match;
  events: MatchEvent[] | null;
  lineups: Lineup[] | null;
  stats: TeamMatchStats[] | null;
  players: PlayerMatchStats[] | null;
  shots: Shot[] | null;
  /** Jogador do jogo, quando a fonte o indica ou quando o nosso rating o determina sem empate. */
  bestPlayer: { player: PlayerRef; side: Side; rating: Rating } | null;
}

export type FormResult = "V" | "E" | "D";

export interface StandingZone {
  id: string;
  label: string;
  /** Classe de cor: subida/qualificação, playoff, descida, etc. */
  kind: "promotion" | "qualification" | "qualification_secondary" | "playoff" | "relegation" | "relegation_playoff";
  fromPosition: number;
  toPosition: number;
}

export interface StandingRow {
  position: number;
  team: TeamRef;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  /** Últimos resultados, do mais antigo para o mais recente. */
  form: FormResult[] | null;
  /** Pontos retirados (negativo) ou transportados (positivo) já incluídos em `points`. */
  pointsAdjustment: number;
  note: string | null;
}

export interface StandingsTable {
  competition: CompetitionRef;
  seasonLabel: string | null;
  stage: string | null;
  group: string | null;
  /** Geral, casa, fora ou forma (pontos nos últimos jogos). */
  type: "total" | "home" | "away" | "form";
  rows: StandingRow[];
  zones: StandingZone[];
  /**
   * Verdadeiro quando inclui jogos que ainda não estão na tabela oficial: a decorrer
   * (classificação ao vivo) ou terminados há pouco, antes de a fonte atualizar a tabela.
   */
  provisional: boolean;
  /** Quantos desses jogos estão a decorrer (0 se a tabela não for provisória). */
  liveMatches: number;
  /** Verdadeiro quando fomos nós a calcular (ex.: distritais), falso quando vem da fonte. */
  computed: boolean;
  provenance: Provenance;
}
