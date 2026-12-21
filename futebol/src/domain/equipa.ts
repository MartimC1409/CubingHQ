import { computeStandings, type StandingsMatch, type StandingsRules } from "./standings";
import { isFinished } from "./status";
import type { CompetitionRef, Match, MatchEvent, Side, StandingRow, TeamMatchStats, TeamRef, TeamStatKey } from "./types";

/**
 * Estatísticas de equipa numa competição e época (secção 5.4), a partir dos jogos terminados:
 * registo casa/fora, médias por jogo com a posição na competição em cada métrica,
 * e golos por intervalo de 15 minutos. Tudo calculado; nada estimado.
 */

/** O que o cálculo usa de um jogo (o modo real lê só isto da base de dados). */
export type TeamMatch = Pick<Match, "status" | "score" | "home" | "away">;
export type TeamGoalEvent = Pick<MatchEvent, "type" | "side" | "minute" | "period" | "cancelled">;

export interface TeamMatchInput {
  match: TeamMatch;
  /** Estatísticas do jogo inteiro (período «total»), quando a fonte as dá. */
  stats: Pick<TeamMatchStats, "home" | "away"> | null;
  /** Eventos, quando a fonte os dá (para os golos por intervalo). Basta os golos; [] = jogo sem golos. */
  events: TeamGoalEvent[] | null;
}

export interface TeamRecord {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  failedToScore: number;
}

export type TeamMetricId =
  | "golos"
  | "sofridos"
  | "sem_sofrer"
  | TeamStatKey
  | "remates_sofridos";

export interface TeamMetricDef {
  id: TeamMetricId;
  label: string;
  unit: "jogo" | "pct";
  /** Qual é o «melhor» na ordenação da competição. */
  better: "higher" | "lower";
}

/** Métricas da secção «Estatísticas» da equipa, por esta ordem. */
export const TEAM_METRICS: TeamMetricDef[] = [
  { id: "golos", label: "Golos marcados", unit: "jogo", better: "higher" },
  { id: "sofridos", label: "Golos sofridos", unit: "jogo", better: "lower" },
  { id: "sem_sofrer", label: "Jogos sem sofrer golos", unit: "pct", better: "higher" },
  { id: "xg", label: "Golos esperados (xG)", unit: "jogo", better: "higher" },
  { id: "shots_total", label: "Remates", unit: "jogo", better: "higher" },
  { id: "shots_on_target", label: "Remates à baliza", unit: "jogo", better: "higher" },
  { id: "remates_sofridos", label: "Remates sofridos", unit: "jogo", better: "lower" },
  { id: "possession", label: "Posse de bola", unit: "pct", better: "higher" },
  { id: "passes_total", label: "Passes", unit: "jogo", better: "higher" },
  { id: "pass_accuracy", label: "Precisão de passe", unit: "pct", better: "higher" },
  { id: "corners", label: "Cantos", unit: "jogo", better: "higher" },
  { id: "tackles", label: "Desarmes", unit: "jogo", better: "higher" },
  { id: "interceptions", label: "Interceções", unit: "jogo", better: "higher" },
  { id: "fouls", label: "Faltas", unit: "jogo", better: "lower" },
  { id: "yellow_cards", label: "Cartões amarelos", unit: "jogo", better: "lower" },
];

export interface TeamMetricValue {
  id: TeamMetricId;
  label: string;
  unit: TeamMetricDef["unit"];
  better: TeamMetricDef["better"];
  value: number;
  /** Jogos em que o valor se conhece (a média é sobre estes). */
  matches: number;
  /** Posição na competição nesta métrica (1 = melhor), com empates partilhados. */
  rank: number | null;
  /** Equipas com a métrica conhecida. */
  rankOf: number;
}

export interface GoalInterval {
  label: string;
  scored: number;
  conceded: number;
}

export interface TeamSeasonStats {
  team: TeamRef;
  competition: CompetitionRef;
  seasonLabel: string | null;
  record: { total: TeamRecord; home: TeamRecord; away: TeamRecord };
  metrics: TeamMetricValue[];
  /** Null quando nenhum jogo tem eventos com minuto. */
  goalsByInterval: GoalInterval[] | null;
  matchesWithEvents: number;
}

export const INTERVAL_LABELS = ["1–15", "16–30", "31–45+", "46–60", "61–75", "76–90+"] as const;
const EXTRA_TIME_LABEL = "Prolongamento";

function emptyRecord(): TeamRecord {
  return { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0, failedToScore: 0 };
}

function addResult(r: TeamRecord, scored: number, conceded: number): void {
  r.played += 1;
  r.goalsFor += scored;
  r.goalsAgainst += conceded;
  if (scored > conceded) r.won += 1;
  else if (scored < conceded) r.lost += 1;
  else r.drawn += 1;
  if (conceded === 0) r.cleanSheets += 1;
  if (scored === 0) r.failedToScore += 1;
}

/** Intervalo de 15 minutos de um golo (descontos contam no fim da parte; prolongamento à parte). */
export function intervalOf(e: Pick<MatchEvent, "minute" | "period">): string | null {
  if (e.minute === null) return null;
  if (e.period === "ET" || (e.period === null && e.minute > 90)) return EXTRA_TIME_LABEL;
  if (e.period === "PEN") return null;
  if (e.period === "1H" || (e.period === null && e.minute <= 45)) return INTERVAL_LABELS[e.minute <= 15 ? 0 : e.minute <= 30 ? 1 : 2];
  return INTERVAL_LABELS[e.minute <= 60 ? 3 : e.minute <= 75 ? 4 : 5];
}

const GOAL_TYPES = new Set(["goal", "penalty_goal", "own_goal"]);

function sideOf(teamId: string, m: TeamMatch): Side | null {
  return m.home.id === teamId ? "home" : m.away.id === teamId ? "away" : null;
}

function metricOf(id: TeamMetricId, side: Side, input: TeamMatchInput): number | null {
  const own = side === "home" ? input.stats?.home : input.stats?.away;
  const other = side === "home" ? input.stats?.away : input.stats?.home;
  const score = input.match.score!;
  switch (id) {
    case "golos":
      return score[side];
    case "sofridos":
      return score[side === "home" ? "away" : "home"];
    case "sem_sofrer":
      return score[side === "home" ? "away" : "home"] === 0 ? 100 : 0;
    case "remates_sofridos":
      return other?.shots_total ?? null;
    default:
      return own?.[id] ?? null;
  }
}

/**
 * Estatísticas de todas as equipas de uma competição e época (precisa de todas para as posições
 * por métrica). Só entram jogos terminados com resultado.
 */
export function competitionTeamStats(teams: TeamRef[], competition: CompetitionRef, seasonLabel: string | null, inputs: TeamMatchInput[]): Map<string, TeamSeasonStats> {
  const finished = inputs.filter((i) => isFinished(i.match.status) && i.match.score !== null);
  const out = new Map<string, TeamSeasonStats>();
  for (const team of teams) {
    const record = { total: emptyRecord(), home: emptyRecord(), away: emptyRecord() };
    const sums = new Map<TeamMetricId, { sum: number; n: number }>();
    const intervals = new Map<string, GoalInterval>([...INTERVAL_LABELS, EXTRA_TIME_LABEL].map((l) => [l, { label: l, scored: 0, conceded: 0 }]));
    let matchesWithEvents = 0;
    for (const input of finished) {
      const side = sideOf(team.id, input.match);
      if (!side) continue;
      const score = input.match.score!;
      const scored = score[side];
      const conceded = score[side === "home" ? "away" : "home"];
      addResult(record.total, scored, conceded);
      addResult(record[side], scored, conceded);
      for (const def of TEAM_METRICS) {
        const v = metricOf(def.id, side, input);
        if (v === null || !Number.isFinite(v)) continue;
        const s = sums.get(def.id) ?? { sum: 0, n: 0 };
        s.sum += v;
        s.n += 1;
        sums.set(def.id, s);
      }
      const goals = (input.events ?? []).filter((e) => GOAL_TYPES.has(e.type) && !e.cancelled);
      // Só conta jogos em que os eventos explicam o resultado (todos os golos com minuto).
      if (input.events && goals.length === scored + conceded && goals.every((e) => e.minute !== null)) {
        matchesWithEvents += 1;
        for (const e of goals) {
          const label = intervalOf(e);
          const slot = label ? intervals.get(label) : undefined;
          if (!slot) continue;
          if (e.side === side) slot.scored += 1;
          else slot.conceded += 1;
        }
      }
    }
    const metrics: TeamMetricValue[] = TEAM_METRICS.flatMap((def) => {
      const s = sums.get(def.id);
      if (!s || s.n === 0) return [];
      return [{ id: def.id, label: def.label, unit: def.unit, better: def.better, value: s.sum / s.n, matches: s.n, rank: null, rankOf: 0 }];
    });
    const extra = intervals.get(EXTRA_TIME_LABEL)!;
    const byInterval = [...INTERVAL_LABELS.map((l) => intervals.get(l)!), ...(extra.scored + extra.conceded > 0 ? [extra] : [])];
    out.set(team.id, {
      team,
      competition,
      seasonLabel,
      record,
      metrics,
      goalsByInterval: matchesWithEvents > 0 ? byInterval : null,
      matchesWithEvents,
    });
  }
  // Posição de cada equipa em cada métrica (empates partilham a posição).
  for (const def of TEAM_METRICS) {
    const values = [...out.values()].map((s) => s.metrics.find((m) => m.id === def.id)).filter((m): m is TeamMetricValue => m !== undefined);
    for (const m of values) {
      const better = values.filter((o) => (def.better === "higher" ? o.value > m.value + 1e-9 : o.value < m.value - 1e-9)).length;
      m.rank = better + 1;
      m.rankOf = values.length;
    }
  }
  return out;
}

export interface PositionPoint {
  matchday: number;
  position: number;
}

/**
 * Posição de uma equipa no fim de cada jornada, recalculada com os jogos até essa jornada.
 * Jornadas por número (os jogos adiados contam na jornada a que pertencem, quando se jogam).
 */
export function positionHistory(input: {
  teamId: string;
  teams: TeamRef[];
  matches: (StandingsMatch & { matchday: number | null })[];
  rules: StandingsRules;
  adjustments?: { teamId: string; points: number; reason: string }[];
}): PositionPoint[] {
  const days = [...new Set(input.matches.map((m) => m.matchday).filter((d): d is number => d !== null))].sort((a, b) => a - b);
  return days.flatMap((day) => {
    const upTo = input.matches.filter((m) => m.matchday !== null && m.matchday <= day);
    const rows: StandingRow[] = computeStandings({ teams: input.teams, matches: upTo, rules: input.rules, adjustments: input.adjustments ?? [] });
    const row = rows.find((r) => r.team.id === input.teamId);
    return row && row.played > 0 ? [{ matchday: day, position: row.position }] : [];
  });
}
