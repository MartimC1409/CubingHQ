import type { z } from "zod";
import { addDays } from "@/domain/time";
import { HttpClient, type FetchLike, type RequestBudget, type RequestPriority } from "../http";
import {
  ProviderShapeError,
  type DetailOptions,
  type FootballProvider,
  type IngestCompetition,
  type IngestMatch,
  type IngestMatchDetail,
  type IngestStandings,
  type MatchQuery,
  type ProviderCapabilities,
} from "../types";
import { mapCompetition, mapMatch, mapStandings } from "./map";
import {
  fdCompetitionListSchema,
  fdMatchListSchema,
  fdMatchSchema,
  fdStandingsResponseSchema,
} from "./schemas";

/**
 * Adaptador da football-data.org (API v4).
 *
 * Factos confirmados na documentação (20/12/2026, via índice de pesquisa):
 * - URL base https://api.football-data.org/v4 e autenticação no cabeçalho X-Auth-Token.
 * - Plano gratuito: 10 pedidos por minuto, 12 competições, resultados e calendários com atraso,
 *   classificações; sem onzes, marcadores nem cartões (página de preços).
 * - `dateTo` é exclusivo (changelog v4).
 */
export const FOOTBALL_DATA_BASE_URL = "https://api.football-data.org/v4/";

/** 10 pedidos por minuto no plano gratuito → um pedido a cada 6,5 s, com margem. */
export const FOOTBALL_DATA_FREE_MIN_INTERVAL_MS = 6_500;

export interface FootballDataOptions {
  apiKey: string;
  budget: RequestBudget;
  minIntervalMs?: number;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

export class FootballDataOrgProvider implements FootballProvider {
  readonly source = "football-data.org" as const;
  readonly capabilities: ProviderCapabilities = {
    liveScores: "com_atraso",
    events: false,
    lineups: false,
    teamStats: false,
    playerStats: false,
    standings: true,
    shots: false,
    xg: false,
  };
  private readonly http: HttpClient;

  constructor(options: FootballDataOptions) {
    this.http = new HttpClient({
      source: this.source,
      baseUrl: FOOTBALL_DATA_BASE_URL,
      headers: { "X-Auth-Token": options.apiKey, Accept: "application/json" },
      budget: options.budget,
      minIntervalMs: options.minIntervalMs ?? FOOTBALL_DATA_FREE_MIN_INTERVAL_MS,
      fetch: options.fetch,
      sleep: options.sleep,
    });
  }

  private async get<T extends z.ZodType>(
    schema: T,
    path: string,
    query: Record<string, string | number | undefined>,
    priority: RequestPriority,
  ): Promise<z.infer<T>> {
    const res = await this.http.get(path, query, priority);
    const parsed = schema.safeParse(res.json);
    if (!parsed.success) {
      throw new ProviderShapeError(
        `Resposta inesperada da football-data.org em ${path}`,
        this.source,
        path,
        parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`),
      );
    }
    return parsed.data;
  }

  async listCompetitions(priority: RequestPriority = "background"): Promise<IngestCompetition[]> {
    const data = await this.get(fdCompetitionListSchema, "competitions", {}, priority);
    return data.competitions.map(mapCompetition);
  }

  /** Jogos de um dia (UTC) de todas as competições da subscrição, num só pedido. */
  async matchesByDate(day: string, competitionIds?: readonly string[], priority: RequestPriority = "fixtures"): Promise<IngestMatch[]> {
    const data = await this.get(
      fdMatchListSchema,
      "matches",
      {
        dateFrom: day,
        dateTo: addDays(day, 1),
        competitions: competitionIds?.length ? competitionIds.join(",") : undefined,
      },
      priority,
    );
    return data.matches.map((m) => mapMatch(m)).filter((m): m is IngestMatch => m !== null);
  }

  async matchesByCompetition(competitionId: string, query: MatchQuery = {}, priority: RequestPriority = "fixtures"): Promise<IngestMatch[]> {
    const status =
      query.status === "live" ? "LIVE" : query.status === "finished" ? "FINISHED" : query.status === "scheduled" ? "SCHEDULED,TIMED" : undefined;
    const data = await this.get(
      fdMatchListSchema,
      `competitions/${encodeURIComponent(competitionId)}/matches`,
      { season: query.season, dateFrom: query.dateFrom, dateTo: query.dateTo, status },
      priority,
    );
    return data.matches.map((m) => mapMatch(m, { id: competitionId, name: "" })).filter((m): m is IngestMatch => m !== null);
  }

  /**
   * Detalhe de um jogo. No plano gratuito não há eventos, onzes nem estatísticas;
   * esses campos (golos, cartões, substituições, onzes) só se mapeiam quando houver
   * plano com «Deep Data» e os nomes forem confirmados na documentação.
   */
  async matchDetail(matchId: string, _options: DetailOptions = {}, priority: RequestPriority = "post_match"): Promise<IngestMatchDetail> {
    const res = await this.http.get(`matches/${encodeURIComponent(matchId)}`, {}, priority);
    // A documentação não deixou claro se o jogo vem na raiz ou dentro de «match».
    const body = res.json as Record<string, unknown> | null;
    const candidate = body && typeof body === "object" && "match" in body ? body.match : body;
    const parsed = fdMatchSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new ProviderShapeError(
        "Resposta inesperada da football-data.org no detalhe do jogo",
        this.source,
        `matches/${matchId}`,
        parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`),
      );
    }
    const match = mapMatch(parsed.data);
    if (!match) throw new ProviderShapeError("Jogo sem equipas definidas", this.source, `matches/${matchId}`, []);
    return { match, events: null, lineups: null, teamStats: null, playerStats: null };
  }

  async standings(competitionId: string, season?: string, priority: RequestPriority = "standings"): Promise<IngestStandings[]> {
    const data = await this.get(
      fdStandingsResponseSchema,
      `competitions/${encodeURIComponent(competitionId)}/standings`,
      { season },
      priority,
    );
    return mapStandings(data, competitionId);
  }
}
