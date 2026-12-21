import type { SeasonLine } from "@/domain/epoca";
import type { TeamSeasonStats } from "@/domain/equipa";
import { assists, cards, cleanSheets, eventsExplainScore, ratingRanking, scorers, teamOfTheRound, type PlayerAppearance, type RankingEvent } from "@/domain/rankings";
import { isFinished, isLive } from "@/domain/status";
import type { Competition, Match, MatchEvent } from "@/domain/types";
import type { CompetitionStats } from "./tipos";

const PLAYED = (m: Match) => isFinished(m.status) || m.status === "awarded" || m.status === "walkover";
/** Uma jornada está fechada quando nenhum jogo está por jogar ou a decorrer (adiados não a prendem). */
const CLOSED = (m: Match) => PLAYED(m) || ["postponed", "cancelled", "abandoned"].includes(m.status);

export interface CompetitionStatsInput {
  /** Jogos da competição na época mostrada. */
  matches: readonly Match[];
  /** Eventos de cada jogo (null quando a fonte não os deu). */
  eventsOf: (matchId: string) => readonly Pick<MatchEvent, "type" | "side" | "player" | "assist" | "cancelled">[] | null;
  /** Jogos que contam (nos distritais, só os confirmados). */
  counts: (m: Match) => boolean;
  lines: readonly SeasonLine[];
  appearances: readonly PlayerAppearance[];
  teams: readonly TeamSeasonStats[];
  /** Sem rankings nem onze de jogadores (ver `hiddenPlayers`): só resultados e números de equipas. */
  hidePlayers: boolean;
}

/** Escalões com jogadores que podem ter menos de 18 anos. */
export function hasMinors(ageGroup: string): boolean {
  return ageGroup === "sub19" || ageGroup === "sub17" || ageGroup === "formacao";
}

/**
 * Porque é que uma competição não mostra rankings de jogadores (secção 11): na formação há
 * menores; nas competições da comunidade não sabemos a idade de quem joga, e um menor numa
 * equipa sénior só pode aparecer, no máximo, pelo nome na ficha do jogo.
 */
export type HiddenPlayers = "formacao" | "comunidade" | null;

export function hiddenPlayers(c: Pick<Competition, "ageGroup" | "coverage">): HiddenPlayers {
  if (hasMinors(c.ageGroup)) return "formacao";
  if (c.coverage === "D") return "comunidade";
  return null;
}

/** Rankings e onze da jornada, iguais em demonstração e com dados reais (o mesmo código nos dois). */
export function competitionStats(input: CompetitionStatsInput): CompetitionStats | null {
  const finished = input.matches.filter((m) => PLAYED(m) && m.score && input.counts(m));
  if (finished.length === 0) return null;
  const events: RankingEvent[] = [];
  let withEvents = 0;
  for (const m of finished) {
    const list = input.eventsOf(m.id);
    if (!list || !eventsExplainScore(list, m.score)) continue;
    withEvents += 1;
    for (const e of list) events.push({ ...e, home: m.home, away: m.away, kickoff: m.kickoff });
  }

  const byId = new Map(input.matches.map((m) => [m.id, m]));
  const stages = new Set(input.matches.map((m) => m.stage ?? ""));
  const roundKey = (m: { stage: string | null; matchday: number | null }) => (m.matchday === null ? null : `${m.stage ?? ""}|${m.matchday}`);
  const rounds = new Map<string, { label: string; first: string; matches: Match[]; apps: PlayerAppearance[] }>();
  for (const m of input.matches) {
    const key = roundKey(m);
    if (!key) continue;
    const r = rounds.get(key) ?? { label: `${stages.size > 1 && m.stage ? `${m.stage} · ` : ""}Jornada ${m.matchday}`, first: m.kickoff ?? "9", matches: [], apps: [] };
    r.matches.push(m);
    if ((m.kickoff ?? "9") < r.first) r.first = m.kickoff ?? "9";
    rounds.set(key, r);
  }
  for (const a of input.appearances) {
    const m = byId.get(a.match.id);
    const key = m ? roundKey(m) : null;
    if (key) rounds.get(key)?.apps.push(a);
  }
  const closed = [...rounds.entries()]
    .filter(([, r]) => r.matches.every(CLOSED) && r.matches.some(PLAYED) && !r.matches.some((m) => isLive(m.status)))
    .sort(([, a], [, b]) => a.first.localeCompare(b.first))
    .map(([key, r]) => ({ key, label: r.label, onze: teamOfTheRound(r.apps) }));

  const clean = cleanSheets(finished.map((m) => ({ home: m.home, away: m.away, score: m.score! })));
  if (input.hidePlayers) {
    return { finished: finished.length, withEvents, scorers: [], assists: [], cards: [], cleanSheets: clean, ratings: null, teams: [...input.teams], rounds: [] };
  }
  return {
    finished: finished.length,
    withEvents,
    scorers: scorers(events),
    assists: assists(events),
    cards: cards(events),
    cleanSheets: clean,
    ratings: ratingRanking(input.lines),
    teams: [...input.teams],
    rounds: closed,
  };
}
