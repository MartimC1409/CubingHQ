import { mainRating, seasonLines, summarize, type Appearance, type SeasonLine } from "@/domain/epoca";
import { competitionTeamStats, positionHistory, type TeamSeasonStats } from "@/domain/equipa";
import { applyLiveResults, computeFormStandings, computeStandings, type StandingsMatch } from "@/domain/standings";
import { isFinished, isLive } from "@/domain/status";
import { addDays, dayKey, dayRangeUtc } from "@/domain/time";
import { trustCountsForStandings } from "@/domain/trust";
import type { Competition, Player, PlayerRef, StandingsTable, Team, TeamRef } from "@/domain/types";
import type { DemoDataset, SquadPlayer, TableConfig } from "@/demo/gerador";
import { matchScore } from "@/lib/pesquisa";
import { competitionStats, hiddenPlayers } from "./competicao";
import { teamForm } from "./forma";
import { appearancesByPlayer, lineKey, linesByCompetition, playerSeasons } from "./jogadores";
import type { CompetitionPageData, DayMatches, MatchPageData, PlayerPageData, Repository, SearchHit, SquadEntry, TeamForm, TeamPageData, TeamPositionHistory } from "./tipos";

/** O jogo pertence a esta tabela (mesma fase e mesmo grupo). */
function inTable(m: { stage: string | null; group: string | null }, table: Pick<TableConfig, "stage" | "group">): boolean {
  return m.stage === table.stage && m.group === table.group;
}

function competitionRefOf(c: Competition) {
  return { id: c.id, slug: c.slug, name: c.name, shortName: c.shortName, area: c.area, scope: c.scope, coverage: c.coverage };
}

/** Repositório em memória: serve o modo demonstração (e os testes). */
export class MemoryRepository implements Repository {
  readonly mode = "demo" as const;
  readonly generatedAt: string;
  private readonly teamsById: Map<string, Team>;
  private playersIndex: { appearances: Map<string, { player: PlayerRef; appearances: Appearance[] }>; groups: Map<string, SeasonLine[]>; squad: Map<string, SquadPlayer> } | null = null;

  constructor(private readonly ds: DemoDataset) {
    this.generatedAt = ds.generatedAt;
    this.teamsById = new Map(ds.teams.map((t) => [t.id, t]));
  }

  /** Índice de jogos por jogador e de linhas por competição (calculado uma vez por conjunto demo). */
  private players() {
    if (!this.playersIndex) {
      const appearances = appearancesByPlayer(this.ds.matches, this.ds.details);
      const squad = new Map<string, SquadPlayer>();
      for (const list of this.ds.squads.values()) for (const p of list) squad.set(p.player.id, p);
      this.playersIndex = { appearances, groups: linesByCompetition(appearances), squad };
    }
    return this.playersIndex;
  }

  async competitions(): Promise<Competition[]> {
    return [...this.ds.competitions].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async associations() {
    return this.ds.associations;
  }

  async matchesForDay(day: string, timeZone: string): Promise<DayMatches> {
    const { start, end } = dayRangeUtc(day, timeZone);
    const today = dayKey(this.generatedAt, timeZone);
    const previous = dayRangeUtc(addDays(day, -1), timeZone);
    const matches = this.ds.matches.filter((m) => {
      if (!m.kickoff) return false;
      if (m.kickoff >= start && m.kickoff < end) return true;
      // «Hoje» inclui jogos de ontem que ainda estão a decorrer (ex.: começou às 23:30).
      return day === today && isLive(m.status) && m.kickoff >= previous.start && m.kickoff < start;
    });
    return { matches, updatedAt: this.generatedAt };
  }

  async matchPage(slug: string): Promise<MatchPageData | null> {
    const match = this.ds.matches.find((m) => m.slug === slug);
    if (!match) return null;
    const detail = this.ds.details.get(match.id);
    const competition = this.ds.competitions.find((c) => c.id === match.competition.id);
    if (!detail || !competition) return null;
    const headToHead = this.ds.matches
      .filter(
        (m) =>
          m.id !== match.id &&
          isFinished(m.status) &&
          m.score !== null &&
          ((m.home.id === match.home.id && m.away.id === match.away.id) || (m.home.id === match.away.id && m.away.id === match.home.id)),
      )
      .sort((a, b) => (b.kickoff ?? "").localeCompare(a.kickoff ?? ""));
    return {
      detail,
      competition,
      standings: (() => {
        const tables = this.standingsFor(competition, ["total"]);
        // A tabela do jogo (mesma fase e grupo); num jogo a eliminar, a da fase anterior da equipa da casa.
        return tables.find((t) => t.stage === match.stage && t.group === match.group) ?? tables.find((t) => t.rows.some((r) => r.team.id === match.home.id)) ?? null;
      })(),
      headToHead,
      form: { home: this.formOf(match.home.id, match.kickoff), away: this.formOf(match.away.id, match.kickoff) },
    };
  }

  async competitionPage(slug: string, season: string | null = null): Promise<CompetitionPageData | null> {
    const competition = this.ds.competitions.find((c) => c.slug === slug);
    if (!competition) return null;
    const matches = this.ds.matches.filter((m) => m.competition.id === competition.id);
    const seasonLabel = matches[0]?.seasonLabel ?? null;
    // A demonstração tem uma só época por competição.
    if (season !== null && season !== seasonLabel) return null;
    const counts = (m: (typeof matches)[number]) => competition.coverage !== "D" || trustCountsForStandings(m.trust);
    const index = this.players();
    const lines = index.groups.get(lineKey({ competition, seasonId: competition.currentSeasonId, seasonLabel })) ?? [];
    const ids = new Set(matches.map((m) => m.id));
    const appearances = [...index.appearances.values()].flatMap((p) => p.appearances.filter((a) => ids.has(a.match.id)).map((a) => ({ ...a, player: p.player })));
    return {
      competition,
      association: this.ds.associations.find((a) => a.slug === competition.associationSlug) ?? null,
      seasonLabel,
      seasons: seasonLabel ? [{ label: seasonLabel, current: true }] : [],
      stages: this.ds.config.get(competition.id)?.stages ?? [],
      standings: this.standingsFor(competition, ["total", "home", "away", "form"]),
      matches,
      stats: competitionStats({
        matches,
        eventsOf: (id) => this.ds.details.get(id)?.events ?? null,
        counts,
        lines,
        appearances,
        teams: [...this.teamStatsFor(competition).values()].filter((t) => t.record.total.played > 0),
        hidePlayers: hiddenPlayers(competition) !== null,
      }),
    };
  }

  async teamPage(slug: string): Promise<TeamPageData | null> {
    const team = this.ds.teams.find((t) => t.slug === slug);
    if (!team) return null;
    const matches = this.ds.matches.filter((m) => m.home.id === team.id || m.away.id === team.id);
    const competitionIds = new Set(matches.map((m) => m.competition.id));
    const competitions = this.ds.competitions.filter((c) => competitionIds.has(c.id));
    const parentId = team.isReserve ? this.ds.teams.find((t) => t.id !== team.id && t.city === team.city && !t.isReserve)?.id : undefined;
    return {
      team,
      parent: parentId ? (this.teamsById.get(parentId) ?? null) : null,
      competitions: competitions.map((c) => ({ id: c.id, slug: c.slug, name: c.name, shortName: c.shortName, area: c.area, scope: c.scope, coverage: c.coverage })),
      matches,
      squad: (this.ds.squads.get(team.id) ?? []).map((p): SquadEntry => {
        const apps = (this.players().appearances.get(p.player.id)?.appearances ?? []).filter((a) => a.team.id === team.id);
        const summary = apps.length > 0 ? summarize(apps) : null;
        return {
          player: p.player,
          position: p.position,
          number: p.number,
          birthDate: p.birthDate,
          nationality: p.nationality,
          season: summary
            ? { appearances: summary.appearances, minutes: summary.minutes, goals: summary.totals.goals ?? null, assists: summary.totals.assists ?? null, rating: mainRating(summary) }
            : null,
        };
      }),
      standings: competitions.flatMap((c) => this.standingsFor(c, ["total"])).filter((s) => s.rows.some((r) => r.team.id === team.id)),
      form: this.formOf(team.id, null),
      seasonStats: competitions.map((c) => this.teamStatsFor(c).get(team.id)).filter((s): s is TeamSeasonStats => s !== undefined && s.record.total.played > 0),
      positionHistory: competitions.flatMap((c): TeamPositionHistory[] => {
        const config = this.ds.config.get(c.id);
        // A primeira tabela da equipa (numa competição com fases, a da 1.ª fase em que entrou).
        const table = config?.tables.find((t) => t.teamIds.includes(team.id));
        if (!config || !table || c.type !== "league") return [];
        const teams = table.teamIds.map((id) => this.teamsById.get(id)).filter((t): t is Team => Boolean(t));
        const matches = this.ds.matches
          .filter((m) => m.competition.id === c.id && inTable(m, table) && isFinished(m.status) && m.score && m.kickoff && (c.coverage !== "D" || trustCountsForStandings(m.trust)))
          .map((m) => ({ id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff!, score: m.score!, awarded: m.status === "awarded", matchday: m.matchday }));
        const points = positionHistory({ teamId: team.id, teams, matches, rules: config.rules, adjustments: table.adjustments });
        return points.length > 1 ? [{ competition: competitionRefOf(c), teams: teams.length, points }] : [];
      }),
    };
  }

  /** Estatísticas de todas as equipas de uma competição (para as posições por métrica). */
  private teamStatsFor(c: Competition): Map<string, TeamSeasonStats> {
    const own = this.ds.matches.filter((m) => m.competition.id === c.id && (c.coverage !== "D" || trustCountsForStandings(m.trust)));
    const teamIds = new Set(own.flatMap((m) => [m.home.id, m.away.id]));
    const teams = [...teamIds].map((id) => this.teamsById.get(id)).filter((t): t is Team => Boolean(t));
    const inputs = own.map((match) => {
      const detail = this.ds.details.get(match.id);
      return { match, stats: detail?.stats?.find((s) => s.period === "total") ?? null, events: detail?.events ?? null };
    });
    return competitionTeamStats(teams, competitionRefOf(c), own[0]?.seasonLabel ?? null, inputs);
  }

  async playerPage(slug: string): Promise<PlayerPageData | null> {
    const index = this.players();
    const entry = [...index.squad.values()].find((p) => p.player.slug === slug);
    if (!entry) return null;
    const team = this.teamsById.get(entry.teamId) ?? null;
    const player: Player = {
      ...entry.player,
      birthDate: entry.birthDate,
      nationality: entry.nationality,
      position: entry.position,
      heightCm: entry.heightCm,
      foot: entry.foot,
      photoUrl: null,
      provenance: team?.provenance ?? { source: "demo", sourceUpdatedAt: this.generatedAt, fetchedAt: this.generatedAt },
    };
    const appearances = index.appearances.get(entry.player.id)?.appearances ?? [];
    return {
      player,
      team: team ? { id: team.id, slug: team.slug, name: team.name, shortName: team.shortName, tla: team.tla, colors: team.colors } : null,
      number: entry.number,
      appearances,
      seasons: playerSeasons(seasonLines(entry.player, appearances, entry.position), index.groups),
    };
  }

  async search(query: string): Promise<SearchHit[]> {
    const hits: SearchHit[] = [];
    for (const t of this.ds.teams) {
      const score = matchScore(query, t.name, t.shortName, t.city, t.tla);
      if (score > 0) hits.push({ type: "team", slug: t.slug, name: t.shortName, detail: t.name, href: `/equipa/${t.slug}`, score });
    }
    for (const c of this.ds.competitions) {
      const score = matchScore(query, c.name, c.shortName);
      if (score > 0) hits.push({ type: "competition", slug: c.slug, name: c.name, detail: c.area, href: `/competicao/${c.slug}`, score });
    }
    for (const [teamId, squad] of this.ds.squads) {
      const team = this.teamsById.get(teamId);
      for (const p of squad) {
        const score = matchScore(query, p.player.name);
        if (score > 0 && p.player.slug) {
          hits.push({ type: "player", slug: p.player.slug, name: p.player.name, detail: team?.shortName ?? "", href: `/jogador/${p.player.slug}`, score: score * 0.98 });
        }
      }
    }
    return hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt")).slice(0, 20);
  }

  /**
   * Classificações calculadas a partir dos jogos: uma por tabela da competição (fase, grupo ou série)
   * e por vista pedida. Com jogos a decorrer, a geral é provisória.
   */
  private standingsFor(competition: Competition, kinds: StandingsTable["type"][]): StandingsTable[] {
    const config = this.ds.config.get(competition.id);
    if (!config || (competition.type !== "league" && competition.type !== "league_cup")) return [];
    const own = this.ds.matches.filter((m) => m.competition.id === competition.id);
    return config.tables.flatMap((table) => {
      const teams: TeamRef[] = table.teamIds.map((id) => this.teamsById.get(id)).filter((t): t is Team => Boolean(t));
      const mine = own.filter((m) => inTable(m, table));
      const counted: StandingsMatch[] = mine
        .filter((m) => isFinished(m.status) && m.score && m.kickoff && (competition.coverage !== "D" || trustCountsForStandings(m.trust)))
        .map((m) => ({ id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff!, score: m.score!, awarded: m.status === "awarded" }));
      const live = mine.filter((m) => isLive(m.status) && m.score);
      const base = {
        competition: competitionRefOf(competition),
        seasonLabel: own[0]?.seasonLabel ?? null,
        stage: table.stage,
        group: table.group,
        computed: true,
        provenance: competition.provenance,
      };
      return kinds.map((type): StandingsTable => {
        if (type === "form") {
          return { ...base, type, rows: computeFormStandings({ teams, matches: counted, rules: config.rules }), zones: [], provisional: false, liveMatches: 0 };
        }
        if (type !== "total") {
          return { ...base, type, rows: computeStandings({ teams, matches: counted, rules: config.rules, venue: type }), zones: [], provisional: false, liveMatches: 0 };
        }
        let rows = computeStandings({ teams, matches: counted, rules: config.rules, adjustments: table.adjustments });
        if (live.length > 0) rows = applyLiveResults(rows, live.map((m) => ({ homeId: m.home.id, awayId: m.away.id, score: m.score! })), config.rules);
        return { ...base, type, rows, zones: table.zones, provisional: live.length > 0, liveMatches: live.length };
      });
    });
  }

  private formOf(teamId: string, before: string | null): TeamForm {
    const matches = this.ds.matches
      .filter((m) => (m.home.id === teamId || m.away.id === teamId) && isFinished(m.status) && m.score && m.kickoff && (!before || m.kickoff < before))
      .sort((a, b) => (b.kickoff ?? "").localeCompare(a.kickoff ?? ""));
    return teamForm(teamId, matches);
  }
}
