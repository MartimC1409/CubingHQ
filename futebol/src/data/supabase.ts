import { z } from "zod";
import { mainRating, seasonLines, summarize } from "@/domain/epoca";
import { bestByRating, withRatings } from "@/domain/rating";
import { addDays, dayKey, dayRangeUtc } from "@/domain/time";
import type { Association, Competition, Lineup, PlayerMatchStats, PlayerStatKey, Rating } from "@/domain/types";
import { CACHE_TAGS } from "./etiquetas";
import {
  associationSchema,
  competitionPageSchema,
  competitionSchema,
  dayMatchesSchema,
  matchPageSchema,
  matchPlayersSchema,
  playerPageSchema,
  searchSchema,
  seasonDataSchema,
  teamPageSchema,
  type SeasonData,
} from "./esquemas";
import { hiddenPlayers } from "./competicao";
import { formTables, realCompetitionStats } from "./competicao-real";
import { seasonIndex, seasonPositionHistory, seasonTeamStats } from "./epoca-real";
import { enrichLineups, teamForm } from "./forma";
import { lineKey, playerSeasons } from "./jogadores";
import type { CompetitionPageData, DayMatches, MatchPageData, Repository, PlayerPageData, SearchHit, SquadEntry, TeamPageData, TeamPositionHistory } from "./tipos";

/**
 * Quanto tempo cada leitura pode ficar em cache. As etiquetas invalidam antes disso quando o worker
 * grava; os prazos limitam o atraso se uma invalidação se perder.
 */
export type ReadLife = "ao-vivo" | "paginas" | "catalogo";

/** Lê uma função api_* da base de dados (em produção, com cache e etiquetas: ver leitura.ts). */
export type Reader = (fn: string, args: Record<string, unknown>, tags: string[], life: ReadLife) => Promise<unknown>;

/**
 * Repositório de dados reais: cada método pede um documento JSON a uma função de leitura
 * (supabase/migrations/20261221000002_leitura.sql) e valida-o antes de o entregar à interface.
 */
export class DatabaseRepository implements Repository {
  readonly mode = "real" as const;

  constructor(
    private readonly read: Reader,
    /** Hora do pedido (UTC): decide o que é «hoje». A hora dos dados vem dos próprios dados. */
    readonly generatedAt: string,
  ) {}

  async competitions(): Promise<Competition[]> {
    const raw = await this.read("api_competitions", {}, [CACHE_TAGS.all, CACHE_TAGS.competitions], "catalogo");
    return z.array(competitionSchema).parse(raw);
  }

  async associations(): Promise<Association[]> {
    const raw = await this.read("api_associations", {}, [CACHE_TAGS.all, CACHE_TAGS.competitions], "catalogo");
    return z.array(associationSchema).parse(raw);
  }

  async matchesForDay(day: string, timeZone: string): Promise<DayMatches> {
    const { start, end } = dayRangeUtc(day, timeZone);
    const isToday = day === dayKey(this.generatedAt, timeZone);
    const previous = addDays(day, -1);
    // «Hoje» inclui jogos de ontem que ainda estão a decorrer (ex.: começou às 23:30).
    const liveFrom = isToday ? dayRangeUtc(previous, timeZone).start : null;
    const tags = [CACHE_TAGS.all, CACHE_TAGS.day(day), ...(isToday ? [CACHE_TAGS.day(previous)] : [])];
    const raw = await this.read("api_matches_for_day", { p_start: start, p_end: end, p_live_from: liveFrom }, tags, "ao-vivo");
    return dayMatchesSchema.parse(raw);
  }

  async matchPage(slug: string): Promise<MatchPageData | null> {
    const tags = [CACHE_TAGS.all, CACHE_TAGS.match(slug)];
    const [raw, rawPlayers] = await Promise.all([
      this.read("api_match_page", { p_slug: slug }, tags, "ao-vivo"),
      this.read("api_match_players", { p_slug: slug }, tags, "ao-vivo"),
    ]);
    const page = matchPageSchema.parse(raw);
    if (!page) return null;
    const { match } = page;
    const players = matchPlayers(matchPlayersSchema.parse(rawPlayers));
    return {
      detail: {
        match,
        events: page.events,
        lineups: withLineupRatings(enrichLineups(page.lineups, page.events), players),
        stats: page.stats,
        players,
        // Mapa de remates: só quando um adaptador o mapear (nível A, ver docs/COBERTURA.md).
        shots: null,
        bestPlayer: players ? bestByRating(players) : null,
      },
      competition: page.competition,
      standings: page.standings,
      headToHead: page.headToHead,
      form: { home: teamForm(match.home.id, page.form.home), away: teamForm(match.away.id, page.form.away) },
    };
  }

  async competitionPage(slug: string, season: string | null = null): Promise<CompetitionPageData | null> {
    const tags = [CACHE_TAGS.all, CACHE_TAGS.competition(slug), CACHE_TAGS.standings(slug)];
    const page = competitionPageSchema.parse(await this.read("api_competition_page", { p_slug: slug, p_season_label: season }, tags, "paginas"));
    if (!page) return null;
    // A hora mostrada na página é a do dado mais recente (jogos ou classificação).
    const competition = page.updatedAt
      ? { ...page.competition, provenance: { ...page.competition.provenance, fetchedAt: page.updatedAt } }
      : page.competition;
    // Ingredientes da época (partilhados com as páginas de equipa e jogador): forma, rankings e onze.
    const data = page.seasonLabel ? await this.seasonData(slug, page.seasonLabel) : null;
    const totals = page.standings.filter((t) => t.type === "total");
    return {
      competition,
      association: page.association,
      seasonLabel: page.seasonLabel,
      seasons: page.seasons,
      stages: page.stages,
      standings: [...page.standings, ...formTables(totals, page.matches, competition, data?.rules ?? null)],
      matches: page.matches,
      stats: realCompetitionStats({ competition, matches: page.matches, data, hidePlayers: hiddenPlayers(competition) !== null }),
    };
  }

  /** Ingredientes de uma época (por omissão, a mostrada), partilhados por todas as páginas que os usam. */
  private async seasonData(competition: string, seasonLabel: string | null = null): Promise<SeasonData | null> {
    const raw = await this.read(
      "api_season_data",
      { p_competition_slug: competition, p_season_label: seasonLabel },
      [CACHE_TAGS.all, CACHE_TAGS.season(competition)],
      "paginas",
    );
    return seasonDataSchema.parse(raw);
  }

  async teamPage(slug: string): Promise<TeamPageData | null> {
    const page = teamPageSchema.parse(await this.read("api_team_page", { p_slug: slug }, [CACHE_TAGS.all, CACHE_TAGS.team(slug)], "paginas"));
    if (!page) return null;
    const teamId = page.team.id;
    const seasons = (await Promise.all(page.competitions.map((c) => this.seasonData(c.slug)))).filter((d): d is SeasonData => d !== null);
    const indexes = seasons.map(seasonIndex);
    // Jogos da equipa em todas as competições da época mostrada (para o plantel).
    const appearances = (playerId: string) =>
      indexes.flatMap((ix) => (ix.appearances.get(playerId)?.appearances ?? []).filter((a) => a.team.id === teamId));
    const seasonOf = (playerId: string): SquadEntry["season"] => {
      const apps = appearances(playerId);
      if (apps.length === 0) return null;
      const summary = summarize(apps);
      return { appearances: summary.appearances, minutes: summary.minutes, goals: summary.totals.goals ?? null, assists: summary.totals.assists ?? null, rating: mainRating(summary) };
    };
    // Sem plantel registado (a fonte não o dá), o plantel são os jogadores que jogaram pela equipa.
    const squad: SquadEntry[] =
      page.squad.length > 0
        ? page.squad.map((p) => ({ ...p, season: seasonOf(p.player.id) }))
        : playedFor(indexes, teamId).map((p) => ({ ...p, number: null, birthDate: null, nationality: null, season: seasonOf(p.player.id) }));
    return {
      team: page.team,
      parent: page.parent,
      competitions: page.competitions,
      matches: page.matches,
      squad,
      standings: page.standings,
      form: teamForm(teamId, page.form),
      seasonStats: seasons.map((d) => seasonTeamStats(d).get(teamId)).filter((s) => s !== undefined && s.record.total.played > 0) as TeamPageData["seasonStats"],
      positionHistory: seasons.map((d) => seasonPositionHistory(d, teamId)).filter((h): h is TeamPositionHistory => h !== null),
    };
  }

  async playerPage(slug: string): Promise<PlayerPageData | null> {
    const page = playerPageSchema.parse(await this.read("api_player_page", { p_slug: slug }, [CACHE_TAGS.all], "paginas"));
    if (!page) return null;
    const seasons = (await Promise.all(page.seasons.map((s) => this.seasonData(s.competition, s.seasonLabel)))).filter((d): d is SeasonData => d !== null);
    const indexes = seasons.map(seasonIndex);
    const appearances = indexes
      .flatMap((ix) => ix.appearances.get(page.player.id)?.appearances ?? [])
      .sort((a, b) => (b.match.kickoff ?? "").localeCompare(a.match.kickoff ?? ""));
    const groups = new Map(indexes.flatMap((ix) => [...ix.groups]));
    const ref = { id: page.player.id, slug: page.player.slug, name: page.player.name, shortName: page.player.shortName };
    const lines = seasonLines(ref, appearances, page.player.position);
    // Hora dos dados: a mais recente entre a ficha e as estatísticas das épocas.
    const updatedAt = [page.player.provenance.fetchedAt, ...seasons.map((d) => d.updatedAt)].filter((d): d is string => d !== null).sort().at(-1)!;
    return {
      player: { ...page.player, provenance: { ...page.player.provenance, fetchedAt: updatedAt } },
      team: page.team,
      number: page.number,
      appearances,
      seasons: playerSeasons(lines, groups).filter((s) => groups.has(lineKey(s.line))),
    };
  }

  async search(query: string): Promise<SearchHit[]> {
    const q = query.trim().slice(0, 80);
    if (q.length < 2) return [];
    const hits = searchSchema.parse(await this.read("api_search", { p_query: q }, [CACHE_TAGS.all], "paginas"));
    return hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt")).slice(0, 20);
  }
}

/** Estatísticas de jogadores de um jogo: rating da fonte ou, sem ele, o nosso (nunca os dois). */
function matchPlayers(page: z.infer<typeof matchPlayersSchema>): PlayerMatchStats[] | null {
  if (!page || page.players.length === 0) return null;
  const players: PlayerMatchStats[] = page.players.map((p) => ({
    player: p.player,
    side: p.side,
    position: p.position,
    rating: p.rating !== null ? ({ value: p.rating, kind: "fornecedor", source: p.source, formulaVersion: null } satisfies Rating) : null,
    stats: p.stats as Partial<Record<PlayerStatKey, number | null>>,
  }));
  return withRatings(players, page.players[0]!.source);
}

/** O rating de cada jogador do onze é o da tabela de jogadores do mesmo jogo. */
function withLineupRatings(lineups: Lineup[] | null, players: PlayerMatchStats[] | null): Lineup[] | null {
  if (!lineups || !players) return lineups;
  const byId = new Map(players.map((p) => [p.player.id, p.rating]));
  const rate = <T extends { player: { id: string }; rating: Rating | null }>(p: T): T => ({ ...p, rating: byId.get(p.player.id) ?? null });
  return lineups.map((l) => ({ ...l, starters: l.starters.map(rate), substitutes: l.substitutes.map(rate) }));
}

/** Jogadores que jogaram por uma equipa nas épocas dadas, com a posição mais comum. */
function playedFor(indexes: ReturnType<typeof seasonIndex>[], teamId: string): Pick<SquadEntry, "player" | "position">[] {
  const seen = new Map<string, Pick<SquadEntry, "player" | "position">>();
  for (const ix of indexes) {
    for (const { player, appearances } of ix.appearances.values()) {
      const own = appearances.filter((a) => a.team.id === teamId);
      if (own.length === 0 || seen.has(player.id)) continue;
      const line = seasonLines(player, own)[0];
      seen.set(player.id, { player, position: line?.position ?? null });
    }
  }
  const order = { G: 1, D: 2, M: 3, A: 4 } as const;
  return [...seen.values()].sort((a, b) => (a.position ? order[a.position] : 5) - (b.position ? order[b.position] : 5) || a.player.name.localeCompare(b.player.name, "pt"));
}

/**
 * Etiquetas que só se conhecem depois de ler (ex.: a competição de um jogo): a página do jogo
 * também mostra a classificação e a forma das equipas, por isso depende delas.
 */
export function derivedTags(fn: string, result: unknown): string[] {
  const r = result as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return [];
  const slugOf = (v: unknown) => (v && typeof v === "object" && typeof (v as { slug?: unknown }).slug === "string" ? (v as { slug: string }).slug : null);
  const tags: string[] = [];
  if (fn === "api_match_page") {
    const comp = slugOf(r.competition);
    const match = r.match as Record<string, unknown> | undefined;
    if (comp) tags.push(CACHE_TAGS.competition(comp), CACHE_TAGS.standings(comp));
    for (const team of [slugOf(match?.home), slugOf(match?.away)]) if (team) tags.push(CACHE_TAGS.team(team));
  }
  if (fn === "api_team_page" && Array.isArray(r.competitions)) {
    for (const c of r.competitions) {
      const comp = slugOf(c);
      if (comp) tags.push(CACHE_TAGS.competition(comp), CACHE_TAGS.standings(comp));
    }
  }
  return [...new Set(tags)];
}
