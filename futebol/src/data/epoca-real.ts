import { PLAYER_STAT_KEYS, type Appearance, type SeasonLine } from "@/domain/epoca";
import { competitionTeamStats, positionHistory, type TeamMatchInput, type TeamSeasonStats } from "@/domain/equipa";
import { withRatings } from "@/domain/rating";
import { GENERIC_RULES } from "@/domain/standings";
import { trustCountsForStandings } from "@/domain/trust";
import type { Match, PlayerMatchStats, PlayerRef, PlayerStatKey, Rating, Side, SourceId, TeamRef, TrustStatus } from "@/domain/types";
import type { SeasonData } from "./esquemas";
import { appearancesByPlayer, linesByCompetition, type AppearanceDetail, type AppearanceMatchSource } from "./jogadores";
import type { TeamPositionHistory } from "./tipos";

/**
 * Modo real da Fase 3: a base de dados entrega os ingredientes de uma época (api_season_data) e
 * aqui montam-se as mesmas estruturas que a demonstração usa, para os cálculos serem os mesmos
 * (src/domain): rating próprio por jogo, agregação da época, características, estatísticas de
 * equipa e posição por jornada.
 */

const KNOWN_KEYS = new Set<string>(PLAYER_STAT_KEYS);

export interface SeasonIndex {
  data: SeasonData;
  /** Jogos de cada jogador nesta época. */
  appearances: Map<string, { player: PlayerRef; appearances: Appearance[] }>;
  /** Linhas de época de todos os jogadores (grupos para as características). */
  groups: Map<string, SeasonLine[]>;
}

function teamOf(data: SeasonData, id: string): TeamRef {
  return data.teams.find((t) => t.id === id) ?? { id, slug: id, name: "Equipa", shortName: "Equipa", tla: null, colors: null };
}

/** Jogos da época no formato que o domínio usa (só os campos que os cálculos leem). */
export function seasonMatches(data: SeasonData): AppearanceMatchSource[] {
  return data.matches.map((m) => ({
    id: m.id,
    slug: m.slug,
    kickoff: m.kickoff,
    status: m.status as Match["status"],
    competition: data.competition,
    seasonId: data.seasonId,
    seasonLabel: data.seasonLabel,
    round: m.round,
    matchday: m.matchday,
    home: teamOf(data, m.home),
    away: teamOf(data, m.away),
    score: m.score,
  }));
}

/** Estatísticas de jogadores de cada jogo, com o rating da fonte ou, sem ele, o nosso. */
export function seasonPlayerStats(data: SeasonData): Map<number, PlayerMatchStats[]> {
  const byMatch = new Map<number, PlayerMatchStats[]>();
  const sourceOf = new Map<number, SourceId>();
  for (const row of data.rows) {
    if (!sourceOf.has(row.m)) sourceOf.set(row.m, row.src);
    const person = data.players[row.p];
    if (!person) continue;
    const stats: Partial<Record<PlayerStatKey, number | null>> = {};
    data.keys.forEach((key, i) => {
      const value = row.x?.[i];
      if (KNOWN_KEYS.has(key) && value !== null && value !== undefined) stats[key as PlayerStatKey] = value;
    });
    if (row.min !== null) stats.minutes = row.min;
    const rating: Rating | null = row.r !== null ? { value: row.r, kind: "fornecedor", source: row.src, formulaVersion: null } : null;
    const list = byMatch.get(row.m) ?? [];
    list.push({
      player: { id: person.id, slug: person.slug, name: person.name, shortName: person.shortName },
      side: row.side,
      position: row.pos ?? person.position,
      rating,
      stats,
    });
    byMatch.set(row.m, list);
  }
  // Por jogo: se a fonte deu rating a alguém, fica só o da fonte; senão, o nosso para todos.
  for (const [m, list] of byMatch) byMatch.set(m, withRatings(list, sourceOf.get(m) ?? "manual"));
  return byMatch;
}

export function seasonIndex(data: SeasonData): SeasonIndex {
  const matches = seasonMatches(data);
  const players = seasonPlayerStats(data);
  // Titulares: só se sabem quando há onze desse lado (st = null quando não há).
  const lineups = new Map<number, Map<Side, string[]>>();
  for (const row of data.rows) {
    if (row.st === null) continue;
    const sides = lineups.get(row.m) ?? new Map<Side, string[]>();
    const list = sides.get(row.side) ?? [];
    const person = data.players[row.p];
    if (row.st && person) list.push(person.id);
    sides.set(row.side, list);
    lineups.set(row.m, sides);
  }
  const details = new Map<string, AppearanceDetail>(
    matches.map((match, i) => {
      const sides = lineups.get(i);
      return [
        match.id,
        {
          players: players.get(i) ?? null,
          lineups: sides ? [...sides].map(([side, ids]) => ({ side, starters: ids.map((id) => ({ player: { id } })) })) : null,
        },
      ];
    }),
  );
  const appearances = appearancesByPlayer(matches, details);
  return {
    data,
    appearances,
    groups: linesByCompetition(appearances),
  };
}

/** Estatísticas de todas as equipas da competição (para a posição em cada métrica). */
export function seasonTeamStats(data: SeasonData): Map<string, TeamSeasonStats> {
  const matches = seasonMatches(data);
  const counts = (i: number) => data.competition.coverage !== "D" || trustCountsForStandings((data.matches[i]?.trust ?? null) as TrustStatus | null);
  const inputs: TeamMatchInput[] = matches.flatMap((match, i) => {
    if (!counts(i)) return [];
    const stats = data.teamStats.filter((s) => s.m === i);
    const home = stats.find((s) => s.side === "home")?.stats;
    const away = stats.find((s) => s.side === "away")?.stats;
    return [
      {
        match,
        stats: home || away ? { home: home ?? {}, away: away ?? {} } : null,
        events: data.matches[i]!.events ? data.goals.filter((g) => g.m === i).map((g) => ({ type: g.type, side: g.side, minute: g.minute, period: g.period, cancelled: false })) : null,
      },
    ];
  });
  const teams = data.teams.filter((t) => matches.some((m, i) => counts(i) && (m.home.id === t.id || m.away.id === t.id)));
  return competitionTeamStats(teams, data.competition, data.seasonLabel, inputs);
}

/**
 * Posição por jornada (só ligas). Com as regras da época guardadas, usa-as; sem elas, usa critérios
 * gerais e diz isso na página (a posição oficial pode diferir em caso de empate).
 */
export function seasonPositionHistory(data: SeasonData, teamId: string): TeamPositionHistory | null {
  if (data.type !== "league") return null;
  const matches = seasonMatches(data)
    .filter((m, i) => m.kickoff && (data.competition.coverage !== "D" || trustCountsForStandings((data.matches[i]?.trust ?? null) as TrustStatus | null)))
    .map((m) => ({ id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff!, score: m.score!, awarded: m.status === "awarded", matchday: m.matchday }));
  if (!matches.some((m) => m.homeId === teamId || m.awayId === teamId)) return null;
  const rules = data.rules ?? GENERIC_RULES;
  const points = positionHistory({ teamId, teams: data.teams, matches, rules, adjustments: data.adjustments });
  return points.length > 1 ? { competition: data.competition, teams: data.teams.length, points, genericRules: data.rules === null } : null;
}
