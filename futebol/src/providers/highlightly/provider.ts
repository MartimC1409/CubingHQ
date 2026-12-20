import type { z } from "zod";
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
import { mapEvents, mapLeague, mapLineups, mapMatch, mapStandings } from "./map";
import {
  hlEventListSchema,
  hlLeagueListSchema,
  hlLineupsSchema,
  hlMatchDetailSchema,
  hlMatchListSchema,
  hlStandingsSchema,
} from "./schemas";

/**
 * Adaptador da Highlightly (Football API).
 *
 * Factos confirmados na documentação (20/12/2026, via índice de pesquisa):
 * - Anfitrião direto soccer.highlightly.net; cabeçalho x-rapidapi-key em todos os pedidos
 *   (x-rapidapi-host só pela RapidAPI, que aqui não se usa).
 * - Plano Basic: 100 pedidos por dia, sem limite por minuto; sem odds.
 * - /matches exige pelo menos um filtro principal (date, leagueId, equipa…); limit por omissão 100.
 * - Onzes disponíveis de 40 min antes do início até 120 min depois.
 */
export const HIGHLIGHTLY_BASE_URL = "https://soccer.highlightly.net/";

export interface HighlightlyOptions {
  apiKey: string;
  budget: RequestBudget;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** Fuso para o filtro por data (o fornecedor usa UTC por omissão). */
  timeZone?: string;
}

export class HighlightlyProvider implements FootballProvider {
  readonly source = "highlightly" as const;
  readonly capabilities: ProviderCapabilities = {
    liveScores: "sim",
    events: true,
    lineups: true,
    // A estrutura das estatísticas não ficou confirmada: só se mapeia depois da auditoria.
    teamStats: false,
    playerStats: false,
    standings: true,
    shots: false,
    xg: false,
  };
  private readonly http: HttpClient;
  private readonly timeZone: string;
  /** Mensagem do bloco «plan» da última resposta (ex.: resultados escondidos no plano gratuito). */
  lastPlanMessage: string | null = null;

  constructor(options: HighlightlyOptions) {
    this.timeZone = options.timeZone ?? "Europe/Lisbon";
    this.http = new HttpClient({
      source: this.source,
      baseUrl: HIGHLIGHTLY_BASE_URL,
      headers: { "x-rapidapi-key": options.apiKey, Accept: "application/json" },
      budget: options.budget,
      minIntervalMs: 1_000,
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
    const body = res.json as { plan?: { message?: string | null } } | null;
    if (body && typeof body === "object" && !Array.isArray(body) && body.plan?.message) this.lastPlanMessage = body.plan.message;
    const parsed = schema.safeParse(res.json);
    if (!parsed.success) {
      throw new ProviderShapeError(
        `Resposta inesperada da Highlightly em ${path}`,
        this.source,
        path,
        parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`),
      );
    }
    return parsed.data;
  }

  async listCompetitions(priority: RequestPriority = "background", filter: { countryCode?: string; leagueName?: string } = {}): Promise<IngestCompetition[]> {
    const out: IngestCompetition[] = [];
    for (let offset = 0; offset < 1000; offset += 100) {
      const page = await this.get(hlLeagueListSchema, "leagues", { countryCode: filter.countryCode, leagueName: filter.leagueName, limit: 100, offset }, priority);
      out.push(...page.data.map(mapLeague));
      const total = page.pagination?.totalCount ?? page.data.length;
      if (offset + 100 >= total || page.data.length === 0) break;
    }
    return out;
  }

  async matchesByDate(day: string, competitionIds?: readonly string[], priority: RequestPriority = "fixtures"): Promise<IngestMatch[]> {
    const leagues = competitionIds?.length ? competitionIds : [undefined];
    const out: IngestMatch[] = [];
    for (const leagueId of leagues) {
      for (let offset = 0; offset < 2000; offset += 100) {
        const page = await this.get(hlMatchListSchema, "matches", { date: day, timezone: this.timeZone, leagueId, limit: 100, offset }, priority);
        out.push(...page.data.map(mapMatch).filter((m): m is IngestMatch => m !== null));
        const total = page.pagination?.totalCount ?? page.data.length;
        if (offset + 100 >= total || page.data.length === 0) break;
      }
    }
    return out;
  }

  async matchesByCompetition(competitionId: string, query: MatchQuery = {}, priority: RequestPriority = "fixtures"): Promise<IngestMatch[]> {
    const out: IngestMatch[] = [];
    for (let offset = 0; offset < 2000; offset += 100) {
      const page = await this.get(hlMatchListSchema, "matches", { leagueId: competitionId, season: query.season, limit: 100, offset }, priority);
      out.push(...page.data.map(mapMatch).filter((m): m is IngestMatch => m !== null));
      const total = page.pagination?.totalCount ?? page.data.length;
      if (offset + 100 >= total || page.data.length === 0) break;
    }
    return out;
  }

  /** Detalhe: 1 pedido (jogo com eventos) + 1 pedido opcional para os onzes. */
  async matchDetail(matchId: string, options: DetailOptions = {}, priority: RequestPriority = "post_match"): Promise<IngestMatchDetail> {
    const data = await this.get(hlMatchDetailSchema, `matches/${encodeURIComponent(matchId)}`, {}, priority);
    const raw = Array.isArray(data) ? data[0] : data;
    if (!raw) throw new ProviderShapeError("Detalhe vazio", this.source, `matches/${matchId}`, []);
    const match = mapMatch(raw);
    if (!match) throw new ProviderShapeError("Jogo sem liga", this.source, `matches/${matchId}`, []);
    const parsedEvents = raw.events ? hlEventListSchema.safeParse(raw.events) : null;
    const events = parsedEvents?.success ? mapEvents(parsedEvents.data, raw.homeTeam.id, raw.awayTeam.id) : null;
    const lineups = options.lineups ? mapLineups(await this.get(hlLineupsSchema, `lineups/${encodeURIComponent(matchId)}`, {}, "lineups")) : null;
    return { match, events, lineups, teamStats: null, playerStats: null };
  }

  /** Só os onzes (1 pedido). Lista vazia enquanto o fornecedor ainda não os tiver. */
  async lineups(matchId: string, priority: RequestPriority = "lineups") {
    return mapLineups(await this.get(hlLineupsSchema, `lineups/${encodeURIComponent(matchId)}`, {}, priority));
  }

  /** Só os eventos (endpoint próprio, pensado para acompanhar um jogo ao vivo). */
  async liveEvents(matchId: string, homeTeamId: string, awayTeamId: string, priority: RequestPriority = "live") {
    const data = await this.get(hlEventListSchema, `events/${encodeURIComponent(matchId)}`, {}, priority);
    return mapEvents(data, homeTeamId, awayTeamId);
  }

  async standings(competitionId: string, season?: string, priority: RequestPriority = "standings"): Promise<IngestStandings[]> {
    if (!season) throw new Error("A Highlightly exige a época para a classificação");
    const data = await this.get(hlStandingsSchema, "standings", { leagueId: competitionId, season }, priority);
    return mapStandings(data, competitionId, season);
  }
}
