import { z } from "zod";
import { addDays, dayKey, dayRangeUtc } from "@/domain/time";
import type { Association, Competition } from "@/domain/types";
import { CACHE_TAGS } from "./etiquetas";
import {
  associationSchema,
  competitionPageSchema,
  competitionSchema,
  dayMatchesSchema,
  matchPageSchema,
  searchSchema,
  teamPageSchema,
} from "./esquemas";
import { enrichLineups, teamForm } from "./forma";
import type { CompetitionPageData, DayMatches, MatchPageData, Repository, PlayerPageData, SearchHit, TeamPageData } from "./tipos";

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
    const raw = await this.read("api_match_page", { p_slug: slug }, [CACHE_TAGS.all, CACHE_TAGS.match(slug)], "ao-vivo");
    const page = matchPageSchema.parse(raw);
    if (!page) return null;
    const { match } = page;
    return {
      detail: {
        match,
        events: page.events,
        lineups: enrichLineups(page.lineups, page.events),
        stats: page.stats,
        // Estatísticas de jogadores, mapa de remates e jogador do jogo chegam na Fase 3.
        players: null,
        shots: null,
        bestPlayer: null,
      },
      competition: page.competition,
      standings: page.standings,
      headToHead: page.headToHead,
      form: { home: teamForm(match.home.id, page.form.home), away: teamForm(match.away.id, page.form.away) },
    };
  }

  async competitionPage(slug: string): Promise<CompetitionPageData | null> {
    const tags = [CACHE_TAGS.all, CACHE_TAGS.competition(slug), CACHE_TAGS.standings(slug)];
    const page = competitionPageSchema.parse(await this.read("api_competition_page", { p_slug: slug }, tags, "paginas"));
    if (!page) return null;
    // A hora mostrada na página é a do dado mais recente (jogos ou classificação).
    const competition = page.updatedAt
      ? { ...page.competition, provenance: { ...page.competition.provenance, fetchedAt: page.updatedAt } }
      : page.competition;
    return { competition, association: page.association, seasonLabel: page.seasonLabel, standings: page.standings, matches: page.matches };
  }

  async teamPage(slug: string): Promise<TeamPageData | null> {
    const page = teamPageSchema.parse(await this.read("api_team_page", { p_slug: slug }, [CACHE_TAGS.all, CACHE_TAGS.team(slug)], "paginas"));
    if (!page) return null;
    return {
      team: page.team,
      parent: page.parent,
      competitions: page.competitions,
      matches: page.matches,
      squad: page.squad.map((p) => ({ ...p, season: null })),
      standings: page.standings,
      form: teamForm(page.team.id, page.form),
      // Estatísticas da equipa e posição por jornada em modo real: parte 3e da Fase 3.
      seasonStats: [],
      positionHistory: [],
    };
  }

  async playerPage(_slug: string): Promise<PlayerPageData | null> {
    // Leitura real da página do jogador: parte 3e da Fase 3 (api_player_page).
    return null;
  }

  async search(query: string): Promise<SearchHit[]> {
    const q = query.trim().slice(0, 80);
    if (q.length < 2) return [];
    const hits = searchSchema.parse(await this.read("api_search", { p_query: q }, [CACHE_TAGS.all], "paginas"));
    return hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt")).slice(0, 20);
  }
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
