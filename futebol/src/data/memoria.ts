import { mainRating, seasonLines, summarize, type Appearance, type SeasonLine } from "@/domain/epoca";
import { competitionTeamStats, positionHistory, type TeamSeasonStats } from "@/domain/equipa";
import { applyLiveResults, computeStandings, type StandingsMatch } from "@/domain/standings";
import { isFinished, isLive } from "@/domain/status";
import { addDays, dayKey, dayRangeUtc } from "@/domain/time";
import { trustCountsForStandings } from "@/domain/trust";
import type { Competition, Player, PlayerRef, StandingsTable, Team, TeamRef } from "@/domain/types";
import type { DemoDataset, SquadPlayer } from "@/demo/gerador";
import { matchScore } from "@/lib/pesquisa";
import { teamForm } from "./forma";
import { appearancesByPlayer, linesByCompetition, playerSeasons } from "./jogadores";
import type { CompetitionPageData, DayMatches, MatchPageData, PlayerPageData, Repository, SearchHit, SquadEntry, TeamForm, TeamPageData, TeamPositionHistory } from "./tipos";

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
      standings: this.standingsFor(competition),
      headToHead,
      form: { home: this.formOf(match.home.id, match.kickoff), away: this.formOf(match.away.id, match.kickoff) },
    };
  }

  async competitionPage(slug: string): Promise<CompetitionPageData | null> {
    const competition = this.ds.competitions.find((c) => c.slug === slug);
    if (!competition) return null;
    return {
      competition,
      association: this.ds.associations.find((a) => a.slug === competition.associationSlug) ?? null,
      seasonLabel: this.ds.matches.find((m) => m.competition.id === competition.id)?.seasonLabel ?? null,
      standings: [this.standingsFor(competition)].filter((t): t is StandingsTable => t !== null),
      matches: this.ds.matches.filter((m) => m.competition.id === competition.id),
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
      standings: competitions.map((c) => this.standingsFor(c)).filter((s): s is StandingsTable => s !== null),
      form: this.formOf(team.id, null),
      seasonStats: competitions.map((c) => this.teamStatsFor(c).get(team.id)).filter((s): s is TeamSeasonStats => s !== undefined && s.record.total.played > 0),
      positionHistory: competitions.flatMap((c): TeamPositionHistory[] => {
        const config = this.ds.config.get(c.id);
        if (!config || c.type !== "league" || !config.teamIds.includes(team.id)) return [];
        const teams = config.teamIds.map((id) => this.teamsById.get(id)).filter((t): t is Team => Boolean(t));
        const matches = this.ds.matches
          .filter((m) => m.competition.id === c.id && isFinished(m.status) && m.score && m.kickoff && (c.coverage !== "D" || trustCountsForStandings(m.trust)))
          .map((m) => ({ id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff!, score: m.score!, awarded: m.status === "awarded", matchday: m.matchday }));
        const points = positionHistory({ teamId: team.id, teams, matches, rules: config.rules, adjustments: config.adjustments });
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

  /** Classificação calculada a partir dos jogos (com jogos a decorrer: provisória). */
  private standingsFor(competition: Competition): StandingsTable | null {
    const config = this.ds.config.get(competition.id);
    if (!config || (competition.type !== "league" && competition.type !== "league_cup")) return null;
    const teams: TeamRef[] = config.teamIds.map((id) => this.teamsById.get(id)).filter((t): t is Team => Boolean(t));
    const own = this.ds.matches.filter((m) => m.competition.id === competition.id);
    const counted: StandingsMatch[] = own
      .filter((m) => isFinished(m.status) && m.score && m.kickoff && (competition.coverage !== "D" || trustCountsForStandings(m.trust)))
      .map((m) => ({ id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff!, score: m.score!, awarded: m.status === "awarded" }));
    let rows = computeStandings({ teams, matches: counted, rules: config.rules, adjustments: config.adjustments });
    const live = own.filter((m) => isLive(m.status) && m.score);
    if (live.length > 0) {
      rows = applyLiveResults(rows, live.map((m) => ({ homeId: m.home.id, awayId: m.away.id, score: m.score! })), config.rules);
    }
    return {
      competition: { id: competition.id, slug: competition.slug, name: competition.name, shortName: competition.shortName, area: competition.area, scope: competition.scope, coverage: competition.coverage },
      seasonLabel: own[0]?.seasonLabel ?? null,
      stage: null,
      group: null,
      type: "total",
      rows,
      zones: config.zones,
      provisional: live.length > 0,
      liveMatches: live.length,
      computed: true,
      provenance: competition.provenance,
    };
  }

  private formOf(teamId: string, before: string | null): TeamForm {
    const matches = this.ds.matches
      .filter((m) => (m.home.id === teamId || m.away.id === teamId) && isFinished(m.status) && m.score && m.kickoff && (!before || m.kickoff < before))
      .sort((a, b) => (b.kickoff ?? "").localeCompare(a.kickoff ?? ""));
    return teamForm(teamId, matches);
  }
}
