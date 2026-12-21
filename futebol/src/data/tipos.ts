import type { CharacteristicsResult } from "@/domain/caracteristicas";
import type { Appearance, RatingAverage, SeasonLine } from "@/domain/epoca";
import type { PositionPoint, TeamSeasonStats } from "@/domain/equipa";
import type {
  Association,
  Competition,
  CompetitionRef,
  FormResult,
  Match,
  MatchDetail,
  Player,
  PlayerRef,
  PositionGroup,
  StandingsTable,
  Team,
  TeamRef,
} from "@/domain/types";

/** Como a app obtém os dados. Duas implementações: memória (demo) e Supabase (dados reais). */
export interface Repository {
  readonly mode: "demo" | "real";
  /** Momento a que os dados se referem (para «Atualizado há X min»). */
  readonly generatedAt: string;
  competitions(): Promise<Competition[]>;
  associations(): Promise<Association[]>;
  matchesForDay(day: string, timeZone: string): Promise<DayMatches>;
  matchPage(slug: string): Promise<MatchPageData | null>;
  competitionPage(slug: string): Promise<CompetitionPageData | null>;
  teamPage(slug: string): Promise<TeamPageData | null>;
  playerPage(slug: string): Promise<PlayerPageData | null>;
  search(query: string): Promise<SearchHit[]>;
}

export interface DayMatches {
  matches: Match[];
  /**
   * Quando o sistema confirmou estes dados pela última vez (UTC). Com jogos ao vivo, a confirmação
   * mais antiga entre eles: é a hora que a interface mostra em «Atualizado às…». Nulo sem jogos.
   */
  updatedAt: string | null;
}

export interface TeamForm {
  results: FormResult[];
  /** Jogos correspondentes, do mais recente para o mais antigo. */
  matches: Match[];
}

export interface MatchPageData {
  detail: MatchDetail;
  competition: Competition;
  standings: StandingsTable | null;
  headToHead: Match[];
  form: { home: TeamForm; away: TeamForm };
}

export interface CompetitionPageData {
  competition: Competition;
  association: Association | null;
  seasonLabel: string | null;
  /** Uma tabela por fase e grupo (ex.: fase de grupos com oito grupos); vazia sem classificação. */
  standings: StandingsTable[];
  matches: Match[];
}

export interface SquadEntry {
  player: PlayerRef;
  position: PositionGroup | null;
  number: number | null;
  /** Só com base legal; nunca de menores inseridos pela comunidade (secção 11). */
  birthDate: string | null;
  nationality: string | null;
  /** Época atual, todas as competições com estatísticas de jogadores; null sem dados. */
  season: SquadSeason | null;
}

export interface SquadSeason {
  appearances: number;
  minutes: number | null;
  goals: number | null;
  assists: number | null;
  /** Média do tipo de rating mais frequente (nunca misturada). */
  rating: RatingAverage | null;
}

export interface TeamPositionHistory {
  competition: CompetitionRef;
  /** Número de equipas da tabela (limite do eixo). */
  teams: number;
  points: PositionPoint[];
  /** Sem os critérios de desempate da época guardados: calculada com critérios gerais (a página avisa). */
  genericRules?: boolean;
}

export interface TeamPageData {
  team: Team;
  parent: Team | null;
  competitions: CompetitionRef[];
  matches: Match[];
  squad: SquadEntry[];
  standings: StandingsTable[];
  form: TeamForm;
  /** Estatísticas por competição (registo, médias com posição na competição, golos por intervalo). */
  seasonStats: TeamSeasonStats[];
  /** Posição por jornada nas ligas. */
  positionHistory: TeamPositionHistory[];
}

export interface SearchHit {
  type: "team" | "competition" | "player";
  slug: string;
  name: string;
  detail: string;
  href: string;
  score: number;
}

export interface PlayerSeason {
  line: SeasonLine;
  /** Características face à mesma posição, competição e época (ou porque não há). */
  characteristics: CharacteristicsResult;
}

export interface PlayerPageData {
  player: Player;
  /** Clube atual e número, quando se conhecem. */
  team: TeamRef | null;
  number: number | null;
  /** Jogos terminados com estatísticas, do mais recente para o mais antigo. */
  appearances: Appearance[];
  /** Uma entrada por competição e época, mais recente primeiro. */
  seasons: PlayerSeason[];
}
