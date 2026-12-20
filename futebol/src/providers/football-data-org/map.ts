import type { CompetitionType, FormResult, MatchStatus, Score } from "@/domain/types";
import type { IngestCompetition, IngestMatch, IngestStandings, IngestTeam } from "../types";
import type { FdCompetition, FdMatch, FdStandingsResponse } from "./schemas";

const SOURCE = "football-data.org" as const;

type FdScoreLine = { home: number | null; away: number | null } | null | undefined;

function line(s: FdScoreLine): Score | null {
  if (!s || s.home === null || s.away === null) return null;
  return { home: s.home, away: s.away };
}

/**
 * Converte o estado da football-data.org para o nosso.
 * - SCHEDULED quer dizer que só há data aproximada; TIMED que a hora está marcada (docs v4).
 * - IN_PLAY não diz em que parte vai. A documentação diz que o resultado ao intervalo passa
 *   de null a um valor quando o jogo entra em PAUSED; por isso, IN_PLAY sem resultado ao
 *   intervalo é a 1.ª parte e com ele é a 2.ª parte.
 */
export function mapStatus(match: Pick<FdMatch, "status" | "score">): MatchStatus {
  const duration = match.score.duration ?? "REGULAR";
  const halfTimeKnown = line(match.score.halfTime) !== null;
  switch (match.status) {
    case "SCHEDULED":
      return "time_tbd";
    case "TIMED":
      return "scheduled";
    case "IN_PLAY":
      if (duration === "PENALTY_SHOOTOUT") return "penalties";
      if (duration === "EXTRA_TIME") return "extra_time";
      return halfTimeKnown ? "second_half" : "first_half";
    case "PAUSED":
      return duration === "REGULAR" ? "half_time" : "break";
    case "EXTRA_TIME":
      return "extra_time";
    case "PENALTY_SHOOTOUT":
      return "penalties";
    case "FINISHED":
      return "finished";
    case "SUSPENDED":
      return "suspended";
    case "POSTPONED":
      return "postponed";
    case "CANCELLED":
      return "cancelled";
    case "AWARDED":
      return "awarded";
    default:
      return "unknown";
  }
}

/**
 * Resultado do jogo SEM o desempate por penáltis.
 * Na v4, `fullTime` é o resultado corrido e, num desempate por penáltis, inclui os golos do
 * desempate (exemplo da página «Dealing with scores»: fullTime 7–6, regularTime 1–1,
 * extraTime 0–0, penalties 6–5). Por isso: tempo regulamentar + prolongamento, ou, se faltar
 * algum, fullTime − penalties.
 */
export function mapScore(score: FdMatch["score"]): { score: Score | null; halfTime: Score | null; penalties: Score | null } {
  const fullTime = line(score.fullTime);
  const halfTime = line(score.halfTime);
  const penalties = score.duration === "PENALTY_SHOOTOUT" ? line(score.penalties) : null;
  if (!fullTime) return { score: null, halfTime, penalties };
  if (score.duration !== "PENALTY_SHOOTOUT" || !penalties) return { score: fullTime, halfTime, penalties };

  const regular = line(score.regularTime);
  const extra = line(score.extraTime);
  if (regular) {
    return {
      score: { home: regular.home + (extra?.home ?? 0), away: regular.away + (extra?.away ?? 0) },
      halfTime,
      penalties,
    };
  }
  return { score: { home: fullTime.home - penalties.home, away: fullTime.away - penalties.away }, halfTime, penalties };
}

function team(t: FdMatch["homeTeam"]): IngestTeam | null {
  if (t.id === null || !t.name) return null;
  return {
    ref: { source: SOURCE, id: String(t.id) },
    name: t.name,
    shortName: t.shortName ?? null,
    tla: t.tla ?? null,
  };
}

function toInt(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function seasonLabel(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start) return null;
  const y1 = start.slice(0, 4);
  const y2 = end?.slice(0, 4);
  if (!y2 || y2 === y1) return y1;
  return `${y1}/${y2.slice(2)}`;
}

/** Jogo da football-data.org → jogo normalizado. Devolve null se as equipas ainda não forem conhecidas. */
export function mapMatch(m: FdMatch, competitionFallback?: { id: string; name: string }): IngestMatch | null {
  const home = team(m.homeTeam);
  const away = team(m.awayTeam);
  if (!home || !away) return null;
  const status = mapStatus(m);
  const { score, halfTime, penalties } = mapScore(m.score);
  const finished = status === "finished" || status === "awarded";
  const duration = m.score.duration ?? "REGULAR";
  const winner =
    m.score.winner === "HOME_TEAM" ? "home" : m.score.winner === "AWAY_TEAM" ? "away" : m.score.winner === "DRAW" ? "draw" : null;
  const competitionId = m.competition ? String(m.competition.id) : competitionFallback?.id;
  if (!competitionId) return null;

  return {
    ref: { source: SOURCE, id: String(m.id) },
    competition: { source: SOURCE, id: competitionId },
    competitionName: m.competition?.name ?? competitionFallback?.name ?? null,
    seasonLabel: seasonLabel(m.season?.startDate, m.season?.endDate),
    kickoff: m.utcDate,
    kickoffTimeKnown: m.status !== "SCHEDULED",
    status,
    rawStatus: m.status,
    minute: toInt(m.minute),
    addedTime: toInt(m.injuryTime),
    home,
    away,
    score: status === "scheduled" || status === "time_tbd" || status === "postponed" || status === "cancelled" ? null : score,
    halfTime,
    penalties,
    decidedBy: !finished
      ? null
      : status === "awarded"
        ? "awarded"
        : duration === "PENALTY_SHOOTOUT"
          ? "penalties"
          : duration === "EXTRA_TIME"
            ? "extra_time"
            : "regular",
    winner: finished ? winner : null,
    stage: m.stage ?? null,
    group: m.group ?? null,
    round: m.matchday ? `Jornada ${m.matchday}` : null,
    matchday: m.matchday ?? null,
    venue: m.venue ?? null,
    referee: m.referees?.find((r) => r.type === "REFEREE")?.name ?? null,
    sourceUpdatedAt: m.lastUpdated ?? null,
  };
}

const COMPETITION_TYPE: Record<string, CompetitionType> = {
  LEAGUE: "league",
  LEAGUE_CUP: "league_cup",
  CUP: "cup",
  PLAYOFFS: "cup",
};

export function mapCompetition(c: FdCompetition): IngestCompetition {
  return {
    ref: { source: SOURCE, id: String(c.id) },
    name: c.name,
    code: c.code ?? null,
    areaName: c.area?.name ?? null,
    areaCode: c.area?.code ?? null,
    type: c.type ? (COMPETITION_TYPE[c.type] ?? null) : null,
    currentSeason: c.currentSeason
      ? {
          label: seasonLabel(c.currentSeason.startDate, c.currentSeason.endDate) ?? "",
          startDate: c.currentSeason.startDate ?? null,
          endDate: c.currentSeason.endDate ?? null,
          currentMatchday: c.currentSeason.currentMatchday ?? null,
        }
      : null,
    seasons: null,
  };
}

/**
 * A forma vem como texto separado por vírgulas («W,W,D,L,W»). A ORDEM (mais antigo ou mais
 * recente primeiro) não ficou confirmada para as classificações — a página «Trend» diz
 * «newest result first» para outro recurso. A auditoria compara com os jogos reais e
 * regista a conclusão em docs/COBERTURA.md; até lá assume-se «mais recente primeiro».
 */
export const FORM_NEWEST_FIRST = true;

export function parseForm(form: string | null | undefined, newestFirst = FORM_NEWEST_FIRST): FormResult[] | null {
  if (!form) return null;
  const map: Record<string, FormResult> = { W: "V", D: "E", L: "D" };
  const results = form
    .split(",")
    .map((s) => map[s.trim().toUpperCase()])
    .filter((r): r is FormResult => r !== undefined);
  if (results.length === 0) return null;
  return newestFirst ? results.reverse() : results;
}

export function mapStandings(res: FdStandingsResponse, competitionId: string): IngestStandings[] {
  const label = seasonLabel(res.season?.startDate, res.season?.endDate);
  return res.standings.map((s) => ({
    competition: { source: SOURCE, id: competitionId },
    seasonLabel: label,
    stage: s.stage ?? null,
    group: s.group ?? null,
    type: s.type === "HOME" ? "home" : s.type === "AWAY" ? "away" : "total",
    rows: s.table.flatMap((r) => {
      const t = team(r.team);
      if (!t) return [];
      return [
        {
          position: r.position,
          team: t,
          played: r.playedGames,
          won: r.won,
          drawn: r.draw,
          lost: r.lost,
          goalsFor: r.goalsFor,
          goalsAgainst: r.goalsAgainst,
          goalDifference: r.goalDifference,
          points: r.points,
          form: parseForm(r.form),
        },
      ];
    }),
  }));
}
