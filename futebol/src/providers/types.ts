import type {
  CompetitionType,
  DecidedBy,
  FormResult,
  MatchEventType,
  MatchStatus,
  PlayerStatKey,
  PositionGroup,
  Score,
  Side,
  SourceId,
  StatPeriod,
  TeamStatKey,
} from "@/domain/types";

/**
 * Contrato comum dos fornecedores de dados (secção 8.3).
 *
 * Cada adaptador converte as respostas do seu fornecedor para os tipos «Ingest*» abaixo.
 * Os tipos do fornecedor (esquemas Zod, nomes de campos) nunca saem da pasta do adaptador.
 * Os identificadores aqui são os do FORNECEDOR; a ingestão liga-os às entidades internas
 * através da tabela external_ids.
 */

export interface ExternalRef {
  source: SourceId;
  id: string;
}

export interface IngestSeason {
  label: string;
  startDate: string | null;
  endDate: string | null;
  currentMatchday: number | null;
}

export interface IngestCompetition {
  ref: ExternalRef;
  name: string;
  /** Código do fornecedor (ex.: «PPL»), quando existe. */
  code: string | null;
  areaName: string | null;
  areaCode: string | null;
  type: CompetitionType | null;
  currentSeason: IngestSeason | null;
  /** Épocas com dados no fornecedor, quando ele as lista. */
  seasons: string[] | null;
}

export interface IngestTeam {
  ref: ExternalRef;
  name: string;
  shortName: string | null;
  tla: string | null;
}

export interface IngestPlayer {
  ref: ExternalRef | null;
  name: string;
}

export interface IngestMatch {
  ref: ExternalRef;
  competition: ExternalRef;
  competitionName: string | null;
  seasonLabel: string | null;
  kickoff: string | null;
  kickoffTimeKnown: boolean;
  status: MatchStatus;
  /** Estado original do fornecedor, para registo e diagnóstico. */
  rawStatus: string;
  minute: number | null;
  addedTime: number | null;
  home: IngestTeam;
  away: IngestTeam;
  /** Golos do jogo sem o desempate por penáltis. */
  score: Score | null;
  halfTime: Score | null;
  penalties: Score | null;
  decidedBy: DecidedBy | null;
  winner: Side | "draw" | null;
  stage: string | null;
  group: string | null;
  round: string | null;
  matchday: number | null;
  venue: string | null;
  referee: string | null;
  sourceUpdatedAt: string | null;
}

export interface IngestEvent {
  type: MatchEventType;
  side: Side;
  minute: number | null;
  addedTime: number | null;
  player: IngestPlayer | null;
  assist: IngestPlayer | null;
  playerOut: IngestPlayer | null;
  detail: string | null;
  cancelled: boolean;
  /** Chave estável dentro do jogo, para não duplicar eventos nem notificações. */
  key: string;
}

export interface IngestLineupPlayer {
  player: IngestPlayer;
  number: number | null;
  position: PositionGroup | null;
  grid: string | null;
  captain: boolean;
}

export interface IngestLineup {
  side: Side;
  confirmed: boolean;
  formation: string | null;
  starters: IngestLineupPlayer[];
  substitutes: IngestLineupPlayer[];
  coach: string | null;
}

export interface IngestTeamStats {
  side: Side;
  period: StatPeriod;
  stats: Partial<Record<TeamStatKey, number | null>>;
  /** Métricas que o fornecedor deu e que ainda não têm correspondência no nosso modelo. */
  unmapped: Record<string, string | number | null>;
}

export interface IngestPlayerStats {
  player: IngestPlayer;
  side: Side;
  rating: number | null;
  stats: Partial<Record<PlayerStatKey, number | null>>;
}

export interface IngestMatchDetail {
  match: IngestMatch;
  events: IngestEvent[] | null;
  lineups: IngestLineup[] | null;
  teamStats: IngestTeamStats[] | null;
  playerStats: IngestPlayerStats[] | null;
}

export interface IngestStandingRow {
  position: number;
  team: IngestTeam;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form: FormResult[] | null;
}

export interface IngestStandings {
  competition: ExternalRef;
  seasonLabel: string | null;
  stage: string | null;
  group: string | null;
  type: "total" | "home" | "away";
  rows: IngestStandingRow[];
}

export interface MatchQuery {
  season?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: "scheduled" | "live" | "finished";
}

export interface DetailOptions {
  /** Pedir onzes (na Highlightly é um pedido extra). */
  lineups?: boolean;
}

/** O que um fornecedor DIZ fornecer. A auditoria confirma com jogos reais. */
export interface ProviderCapabilities {
  liveScores: "sim" | "com_atraso" | "nao";
  events: boolean;
  lineups: boolean;
  teamStats: boolean;
  playerStats: boolean;
  standings: boolean;
  shots: boolean;
  xg: boolean;
}

export interface FootballProvider {
  readonly source: SourceId;
  readonly capabilities: ProviderCapabilities;
  listCompetitions(): Promise<IngestCompetition[]>;
  matchesByDate(day: string, competitionIds?: readonly string[]): Promise<IngestMatch[]>;
  matchesByCompetition(competitionId: string, query?: MatchQuery): Promise<IngestMatch[]>;
  matchDetail(matchId: string, options?: DetailOptions): Promise<IngestMatchDetail>;
  standings(competitionId: string, season?: string): Promise<IngestStandings[]>;
}

/** Erro de um fornecedor com contexto suficiente para o registo (nunca inclui a chave). */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly source: SourceId,
    readonly status: number | null,
    readonly path: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** A resposta não tinha a forma esperada (a validação Zod falhou). */
export class ProviderShapeError extends Error {
  constructor(
    message: string,
    readonly source: SourceId,
    readonly path: string,
    readonly issues: string[],
  ) {
    super(message);
    this.name = "ProviderShapeError";
  }
}
