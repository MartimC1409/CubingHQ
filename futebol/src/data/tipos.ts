import type {
  Association,
  Competition,
  CompetitionRef,
  FormResult,
  Match,
  MatchDetail,
  PlayerRef,
  PositionGroup,
  StandingsTable,
  Team,
} from "@/domain/types";

/** Como a app obtém os dados. Duas implementações: memória (demo) e Supabase (dados reais). */
export interface Repository {
  readonly mode: "demo" | "real";
  /** Momento a que os dados se referem (para «Atualizado há X min»). */
  readonly generatedAt: string;
  competitions(): Promise<Competition[]>;
  associations(): Promise<Association[]>;
  matchesForDay(day: string, timeZone: string): Promise<Match[]>;
  matchPage(slug: string): Promise<MatchPageData | null>;
  competitionPage(slug: string): Promise<CompetitionPageData | null>;
  teamPage(slug: string): Promise<TeamPageData | null>;
  search(query: string): Promise<SearchHit[]>;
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
  standings: StandingsTable | null;
  matches: Match[];
}

export interface SquadEntry {
  player: PlayerRef;
  position: PositionGroup | null;
  number: number | null;
}

export interface TeamPageData {
  team: Team;
  parent: Team | null;
  competitions: CompetitionRef[];
  matches: Match[];
  squad: SquadEntry[];
  standings: StandingsTable[];
  form: TeamForm;
}

export interface SearchHit {
  type: "team" | "competition" | "player";
  slug: string;
  name: string;
  detail: string;
  href: string;
  score: number;
}
