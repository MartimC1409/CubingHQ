import type { MatchEventType, MatchStatus, PositionGroup, Score, Side } from "@/domain/types";
import type {
  IngestCompetition,
  IngestEvent,
  IngestLineup,
  IngestLineupPlayer,
  IngestMatch,
  IngestStandings,
  IngestTeam,
} from "../types";
import type { HlEvent, HlLeague, HlMatch, HlStandings } from "./schemas";
import type { hlLineupsSchema } from "./schemas";
import type { z } from "zod";

const SOURCE = "highlightly" as const;

/** Estados documentados na tabela de estados de jogo de futebol da Highlightly. */
const STATUS_MAP: Record<string, { status: MatchStatus; decided?: "regular" | "extra_time" | "penalties" | "awarded" }> = {
  "to be announced": { status: "time_tbd" },
  "not started": { status: "scheduled" },
  "first half": { status: "first_half" },
  "half time": { status: "half_time" },
  "second half": { status: "second_half" },
  "extra time": { status: "extra_time" },
  "break time": { status: "break" },
  penalties: { status: "penalties" },
  "in progress": { status: "in_progress" },
  finished: { status: "finished", decided: "regular" },
  "finished after extra time": { status: "finished", decided: "extra_time" },
  "finished after penalties": { status: "finished", decided: "penalties" },
  postponed: { status: "postponed" },
  suspended: { status: "suspended" },
  cancelled: { status: "cancelled" },
  interrupted: { status: "interrupted" },
  abandoned: { status: "abandoned" },
  awarded: { status: "awarded", decided: "awarded" },
  unknown: { status: "unknown" },
};

export function mapStatus(description: string): { status: MatchStatus; decided: "regular" | "extra_time" | "penalties" | "awarded" | null } {
  const entry = STATUS_MAP[description.trim().toLowerCase()];
  return entry ? { status: entry.status, decided: entry.decided ?? null } : { status: "unknown", decided: null };
}

/** «3 - 1» → {home: 3, away: 1}. Aceita espaços variáveis; devolve null se não for um resultado. */
export function parseScoreString(value: string | null | undefined): Score | null {
  if (!value) return null;
  const m = /^\s*(\d+)\s*[-–:]\s*(\d+)\s*$/.exec(value);
  if (!m) return null;
  return { home: Number(m[1]), away: Number(m[2]) };
}

/** «45+1» → minuto 45, compensação 1. */
export function parseEventTime(value: string | number | null | undefined): { minute: number | null; added: number | null } {
  if (value === null || value === undefined || value === "") return { minute: null, added: null };
  if (typeof value === "number") return { minute: Math.trunc(value), added: null };
  const m = /^\s*(\d+)\s*(?:\+\s*(\d+))?\s*'?\s*$/.exec(value);
  if (!m) return { minute: null, added: null };
  return { minute: Number(m[1]), added: m[2] ? Number(m[2]) : null };
}

/**
 * Jornada ou eliminatória da Highlightly em português. Os textos vêm em inglês («Regular Season - 15»,
 * exemplo da documentação); os que não se reconhecem ficam como vieram e a auditoria lista-os.
 */
const ROUND_LABEL: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^regular season\s*-\s*(\d+)$/i, (m) => `Jornada ${m[1]}`],
  [/^(?:league stage|group stage|group [a-z])\s*-\s*(\d+)$/i, (m) => `Jornada ${m[1]}`],
  [/^round of 16$|^8th finals$/i, () => "Oitavos de final"],
  [/^round of 32$|^16th finals$/i, () => "16 avos de final"],
  [/^round of 64$|^32nd finals$/i, () => "32 avos de final"],
  [/^quarter-?finals?$/i, () => "Quartos de final"],
  [/^semi-?finals?$/i, () => "Meias-finais"],
  [/^3rd place final$|^third place$/i, () => "Jogo do 3.º lugar"],
  [/^final$/i, () => "Final"],
  [/^(\d+)(?:st|nd|rd|th) round$/i, (m) => `${m[1]}.ª eliminatória`],
];

export function roundLabel(value: string | null | undefined): { round: string | null; matchday: number | null } {
  if (!value) return { round: null, matchday: null };
  const text = value.trim();
  for (const [re, label] of ROUND_LABEL) {
    const m = re.exec(text);
    if (m) {
      const round = label(m);
      const day = /^Jornada (\d+)$/.exec(round);
      return { round, matchday: day ? Number(day[1]) : null };
    }
  }
  return { round: text, matchday: null };
}

function team(t: HlMatch["homeTeam"]): IngestTeam {
  return { ref: { source: SOURCE, id: t.id }, name: t.name, shortName: null, tla: null };
}

function seasonLabel(season: number | string | null | undefined): string | null {
  if (season === null || season === undefined || season === "") return null;
  return String(season);
}

export function mapMatch(m: HlMatch): IngestMatch | null {
  if (!m.league) return null;
  const { status, decided } = mapStatus(m.state.description);
  const clock = parseEventTime(m.state.clock ?? null);
  // POR CONFIRMAR: se «current» inclui ou não os golos do desempate. A auditoria compara
  // com os eventos de um jogo decidido nos penáltis e regista a conclusão.
  const score = parseScoreString(m.state.score?.current);
  const penalties = parseScoreString(m.state.score?.penalties);
  const notStarted = status === "scheduled" || status === "time_tbd" || status === "postponed" || status === "cancelled";
  const finished = status === "finished" || status === "awarded";
  const kickoff = m.date && Number.isFinite(Date.parse(m.date)) ? new Date(Date.parse(m.date)).toISOString() : null;
  let winner: Side | "draw" | null = null;
  if (finished && score) {
    winner = score.home > score.away ? "home" : score.away > score.home ? "away" : "draw";
    if (winner === "draw" && penalties) winner = penalties.home > penalties.away ? "home" : penalties.away > penalties.home ? "away" : "draw";
  }
  return {
    ref: { source: SOURCE, id: m.id },
    competition: { source: SOURCE, id: m.league.id },
    competitionName: m.league.name ?? null,
    seasonLabel: seasonLabel(m.league.season),
    kickoff,
    kickoffTimeKnown: status !== "time_tbd" && kickoff !== null,
    status,
    rawStatus: m.state.description,
    minute: status === "first_half" || status === "second_half" || status === "extra_time" || status === "in_progress" ? clock.minute : null,
    addedTime: null,
    home: team(m.homeTeam),
    away: team(m.awayTeam),
    score: notStarted ? null : score,
    halfTime: null,
    penalties,
    decidedBy: finished ? decided : null,
    winner,
    stage: null,
    group: null,
    round: roundLabel(m.round).round,
    matchday: roundLabel(m.round).matchday,
    venue: m.venue?.name ?? null,
    referee: m.referee?.name ?? null,
    sourceUpdatedAt: null,
  };
}

/**
 * Tipos de evento documentados: Goal, Own Goal, Penalty, Missed Penalty, Yellow Card,
 * Red Card, Substitution, VAR Goal Confirmed, VAR Goal Cancelled, VAR Penalty,
 * VAR Penalty Cancelled, VAR Goal Cancelled - Offside.
 */
const EVENT_TYPE: Record<string, MatchEventType> = {
  goal: "goal",
  "own goal": "own_goal",
  penalty: "penalty_goal",
  "missed penalty": "penalty_missed",
  "yellow card": "yellow_card",
  "red card": "red_card",
  substitution: "substitution",
  "var goal confirmed": "var",
  "var goal cancelled": "goal_disallowed",
  "var goal cancelled - offside": "goal_disallowed",
  "var penalty": "var",
  "var penalty cancelled": "var",
};

/**
 * POR CONFIRMAR: num autogolo, se «team» é a equipa do jogador ou a equipa beneficiada.
 * Assume-se a equipa do jogador; a auditoria verifica comparando com o resultado.
 */
export const OWN_GOAL_TEAM_IS_PLAYER_TEAM = true;

/** Tipos de evento que o adaptador sabe converter (a auditoria lista os restantes). */
export function isKnownEventType(type: string): boolean {
  return type.trim().toLowerCase() in EVENT_TYPE;
}

export function mapEvents(events: readonly HlEvent[], homeTeamId: string, awayTeamId: string): IngestEvent[] {
  const out: IngestEvent[] = [];
  const seen = new Map<string, number>();
  for (const e of events) {
    const type = EVENT_TYPE[e.type.trim().toLowerCase()];
    if (!type) continue;
    const teamId = e.team?.id ?? null;
    const playerSide: Side | null = teamId === homeTeamId ? "home" : teamId === awayTeamId ? "away" : null;
    if (!playerSide) continue;
    const side: Side = type === "own_goal" && OWN_GOAL_TEAM_IS_PLAYER_TEAM ? (playerSide === "home" ? "away" : "home") : playerSide;
    const { minute, added } = parseEventTime(e.time ?? null);
    const assistName = typeof e.assist === "string" && e.assist.trim() !== "" && e.assist !== "0" ? e.assist : null;
    const baseKey = `${type}:${side}:${minute ?? "?"}:${added ?? 0}:${e.playerId ?? e.player ?? "?"}`;
    const n = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, n);
    out.push({
      type,
      side,
      minute,
      addedTime: added,
      player: e.player ? { ref: e.playerId ? { source: SOURCE, id: String(e.playerId) } : null, name: e.player } : null,
      assist: type === "substitution" ? null : assistName ? { ref: e.assistingPlayerId && String(e.assistingPlayerId) !== "0" ? { source: SOURCE, id: String(e.assistingPlayerId) } : null, name: assistName } : null,
      playerOut: type === "substitution" && e.substituted ? { ref: null, name: e.substituted } : null,
      detail: type === "var" || type === "goal_disallowed" ? e.type : null,
      cancelled: false,
      key: n > 1 ? `${baseKey}#${n}` : baseKey,
    });
  }
  return out;
}

const POSITION: Record<string, PositionGroup> = {
  goalkeeper: "G",
  defender: "D",
  midfielder: "M",
  forward: "A",
  attacker: "A",
};

type HlLineups = z.infer<typeof hlLineupsSchema>;

function lineupPlayers(rows: HlLineups["homeTeam"]["initialLineup"]): IngestLineupPlayer[] {
  // A 1.ª linha é o guarda-redes e cada linha seguinte segue o esquema (documentação «Lineups»).
  return (rows ?? []).flatMap((row, r) =>
    row.map((p, c) => ({
      player: { ref: p.id ? { source: SOURCE, id: p.id } : null, name: p.name },
      number: p.number === null || p.number === undefined || p.number === "" ? null : Number(p.number),
      position: p.position ? (POSITION[p.position.trim().toLowerCase()] ?? null) : null,
      grid: `${r + 1}:${c + 1}`,
      captain: false,
    })),
  );
}

export function mapLineups(l: HlLineups): IngestLineup[] {
  const one = (side: Side, t: HlLineups["homeTeam"]): IngestLineup => ({
    side,
    // A Highlightly publica os onzes a partir de 40 min antes do início; tratam-se como confirmados.
    confirmed: true,
    formation: t.formation ?? null,
    starters: lineupPlayers(t.initialLineup),
    substitutes: (t.substitutes ?? []).map((p) => ({
      player: { ref: p.id ? { source: SOURCE, id: p.id } : null, name: p.name },
      number: p.number === null || p.number === undefined || p.number === "" ? null : Number(p.number),
      position: p.position ? (POSITION[p.position.trim().toLowerCase()] ?? null) : null,
      grid: null,
      captain: false,
    })),
    coach: null,
  });
  // Um lado sem titulares ainda não foi publicado: não se guarda (volta a pedir-se mais tarde).
  return [one("home", l.homeTeam), one("away", l.awayTeam)].filter((x) => x.starters.length > 0);
}

export function mapStandings(s: HlStandings, leagueId: string, season: string): IngestStandings[] {
  // Só a tabela total: as tabelas casa/fora calculam-se a partir dos jogos com as regras
  // da competição, porque a documentação não diz como a fonte conta os pontos nessas tabelas.
  return s.groups.map((g) => ({
    competition: { source: SOURCE, id: leagueId },
    seasonLabel: season,
    stage: null,
    group: g.name ?? null,
    type: "total" as const,
    rows: g.standings.map((r) => ({
      position: r.position,
      team: { ref: { source: SOURCE, id: r.team.id }, name: r.team.name, shortName: null, tla: null },
      played: r.total.games,
      won: r.total.wins,
      drawn: r.total.draws,
      lost: r.total.loses,
      goalsFor: r.total.scoredGoals,
      goalsAgainst: r.total.receivedGoals,
      goalDifference: r.total.scoredGoals - r.total.receivedGoals,
      points: r.points,
      form: null,
    })),
  }));
}

/** Época: a forma de cada entrada em «seasons» não ficou confirmada; aceita número, texto ou {season}. */
export function seasonsOf(league: HlLeague): string[] {
  return (league.seasons ?? [])
    .map((s) => {
      if (typeof s === "number" || typeof s === "string") return String(s);
      if (s && typeof s === "object" && "season" in s) return String((s as { season: unknown }).season);
      return null;
    })
    .filter((s): s is string => s !== null && s !== "");
}

export function mapLeague(l: HlLeague): IngestCompetition {
  const seasons = seasonsOf(l);
  return {
    ref: { source: SOURCE, id: l.id },
    name: l.name,
    code: null,
    areaName: l.country?.name ?? null,
    areaCode: l.country?.code ?? null,
    type: null,
    currentSeason: seasons.length ? { label: seasons.sort().at(-1) as string, startDate: null, endDate: null, currentMatchday: null } : null,
    seasons: seasons.length ? seasons : null,
  };
}
