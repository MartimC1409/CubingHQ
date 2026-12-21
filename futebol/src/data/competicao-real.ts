import { computeFormStandings, GENERIC_RULES, type StandingsMatch, type StandingsRules } from "@/domain/standings";
import { isFinished } from "@/domain/status";
import { trustCountsForStandings } from "@/domain/trust";
import type { Competition, Match, MatchEvent, StandingsTable } from "@/domain/types";
import { competitionStats } from "./competicao";
import { seasonIndex, seasonTeamStats } from "./epoca-real";
import type { SeasonData } from "./esquemas";
import type { CompetitionStats } from "./tipos";

/**
 * Modo real da página da competição: o que não vem pronto da base de dados calcula-se aqui com o
 * mesmo código da demonstração (forma recente, rankings e onze da jornada).
 */

const counts = (competition: Pick<Competition, "coverage">) => (m: Match) => competition.coverage !== "D" || trustCountsForStandings(m.trust);

/**
 * Tabela da forma para cada tabela geral, com os jogos dessa fase e grupo. Com uma só tabela, conta
 * qualquer jogo entre equipas dela (a fonte pode dar a fase na tabela e não nos jogos, ou o contrário).
 */
export function formTables(totals: readonly StandingsTable[], matches: readonly Match[], competition: Pick<Competition, "coverage">, rules: StandingsRules | null): StandingsTable[] {
  const countsFor = counts(competition);
  const single = totals.length === 1;
  return totals.flatMap((t) => {
    const teams = t.rows.map((r) => r.team);
    const ids = new Set(teams.map((x) => x.id));
    const played: StandingsMatch[] = matches
      .filter((m) => (isFinished(m.status) || m.status === "awarded") && m.score && m.kickoff && countsFor(m))
      .filter((m) => ids.has(m.home.id) && ids.has(m.away.id) && (single || (m.stage === t.stage && m.group === t.group)))
      .map((m) => ({ id: m.id, homeId: m.home.id, awayId: m.away.id, kickoff: m.kickoff!, score: m.score!, awarded: m.status === "awarded" }));
    if (played.length === 0) return [];
    return [
      {
        ...t,
        type: "form" as const,
        rows: computeFormStandings({ teams, matches: played, rules: rules ?? GENERIC_RULES }),
        zones: [],
        provisional: false,
        liveMatches: 0,
        computed: true,
      },
    ];
  });
}

/** Rankings e onze a partir dos ingredientes da época; sem eles (ex.: formação), só o que os resultados dão. */
export function realCompetitionStats(input: { competition: Competition; matches: readonly Match[]; data: SeasonData | null; hidePlayers: boolean }): CompetitionStats | null {
  const { competition, matches, data, hidePlayers } = input;
  if (!data) {
    return competitionStats({ matches, eventsOf: () => null, counts: counts(competition), lines: [], appearances: [], teams: [], hidePlayers });
  }
  const events = new Map<string, Pick<MatchEvent, "type" | "side" | "player" | "assist" | "cancelled">[]>();
  data.matches.forEach((m, i) => {
    if (!m.events) return;
    events.set(
      m.id,
      data.rankingEvents.filter((e) => e.m === i).map((e) => ({ type: e.type, side: e.side, player: e.player, assist: e.assist, cancelled: e.cancelled })),
    );
  });
  const index = seasonIndex(data);
  return competitionStats({
    matches,
    eventsOf: (id) => events.get(id) ?? null,
    counts: counts(competition),
    lines: [...index.groups.values()].flat(),
    appearances: [...index.appearances.values()].flatMap((p) => p.appearances.map((a) => ({ ...a, player: p.player }))),
    teams: [...seasonTeamStats(data).values()].filter((t) => t.record.total.played > 0),
    hidePlayers,
  });
}
