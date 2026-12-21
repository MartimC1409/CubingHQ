import { isFinished, isLive } from "./status";
import type { Match, Score, TeamRef } from "./types";

/**
 * Eliminatórias em árvore (secção 5.7) a partir dos jogos, sem nada fixo no código:
 * nem o número de rondas, nem o número de mãos, nem a regra dos golos fora.
 *
 * Quem passa decide-se, por esta ordem: decisão na secretaria; penáltis do jogo decisivo;
 * agregado diferente; e, se nada disso chegar (ex.: uma regra que não conhecemos), a presença
 * de uma das equipas numa ronda seguinte. Se nenhuma regra decidir, fica por decidir.
 */

export type StageKind = "league" | "groups" | "knockout" | "playoff";

export interface StageInfo {
  name: string;
  kind: StageKind;
  order: number;
}

export type TieDecision = "resultado" | "prolongamento" | "penaltis" | "secretaria" | "ronda_seguinte";

export interface KnockoutTie {
  id: string;
  round: string;
  /** A primeira é a equipa da casa no primeiro jogo. */
  teams: [TeamRef, TeamRef];
  legs: Match[];
  /** Golos somados (prolongamento incluído, penáltis não), do ponto de vista de `teams[0]`. */
  aggregate: Score | null;
  /** Penáltis do jogo decisivo, do ponto de vista de `teams[0]`. */
  penalties: Score | null;
  winner: TeamRef | null;
  decidedBy: TieDecision | null;
  state: "por_jogar" | "a_decorrer" | "terminada";
}

export interface KnockoutRound {
  name: string;
  ties: KnockoutTie[];
}

const DONE = new Set(["awarded", "walkover"]);
const isDone = (m: Match) => isFinished(m.status) || DONE.has(m.status);

/** Jogos a eliminar: os das fases do tipo eliminatória; sem fases conhecidas, os que não são de jornada nem de grupo. */
export function knockoutMatches(matches: readonly Match[], stages: readonly StageInfo[] = []): Match[] {
  const kinds = new Map(stages.map((s) => [s.name, s.kind]));
  return matches.filter((m) => {
    const kind = m.stage ? kinds.get(m.stage) : undefined;
    if (kind) return kind === "knockout" || kind === "playoff";
    return m.group === null && m.matchday === null && (m.round !== null || m.stage !== null);
  });
}

function oriented(score: Score, leg: Match, first: TeamRef): Score {
  return leg.home.id === first.id ? score : { home: score.away, away: score.home };
}

function buildTie(round: string, legs: Match[]): KnockoutTie {
  const sorted = [...legs].sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0) || (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9"));
  const first = sorted[0]!;
  const teams: [TeamRef, TeamRef] = [first.home, first.away];
  const last = sorted[sorted.length - 1]!;

  const counted = sorted.filter((leg) => leg.score && (isDone(leg) || isLive(leg.status)));
  const aggregate: Score | null = counted.length
    ? counted.reduce<Score>(
        (sum, leg) => {
          const s = oriented(leg.score!, leg, teams[0]);
          return { home: sum.home + s.home, away: sum.away + s.away };
        },
        { home: 0, away: 0 },
      )
    : null;

  // Uma 1.ª mão sem 2.ª mão nos dados: a eliminatória ainda não acabou.
  const missingSecondLeg = sorted.some((m) => m.leg === 1) && !sorted.some((m) => (m.leg ?? 0) >= 2);
  const allDone = sorted.every(isDone) && !missingSecondLeg;
  const started = sorted.some((m) => isDone(m) || isLive(m.status));
  const state: KnockoutTie["state"] = allDone ? "terminada" : started ? "a_decorrer" : "por_jogar";

  const penalties = last.penalties ? oriented(last.penalties, last, teams[0]) : null;
  let winner: TeamRef | null = null;
  let decidedBy: TieDecision | null = null;
  const awarded = sorted.find((m) => DONE.has(m.status) && (m.winner === "home" || m.winner === "away"));
  if (awarded) {
    winner = awarded.winner === "home" ? awarded.home : awarded.away;
    decidedBy = "secretaria";
  } else if (state === "terminada" && aggregate) {
    if (penalties && penalties.home !== penalties.away) {
      winner = penalties.home > penalties.away ? teams[0] : teams[1];
      decidedBy = "penaltis";
    } else if (aggregate.home !== aggregate.away) {
      winner = aggregate.home > aggregate.away ? teams[0] : teams[1];
      decidedBy = last.decidedBy === "extra_time" ? "prolongamento" : "resultado";
    }
  }
  const ids = [teams[0].id, teams[1].id].sort();
  return { id: `${round}|${ids.join("|")}`, round, teams, legs: sorted, aggregate, penalties, winner, decidedBy, state };
}

/**
 * Rondas por ordem (a primeira primeiro) e eliminatórias ordenadas em árvore: as duas que
 * alimentam a mesma eliminatória da ronda seguinte ficam juntas, pela ordem dessa.
 */
export function knockoutRounds(matches: readonly Match[], stages: readonly StageInfo[] = []): KnockoutRound[] {
  const ko = knockoutMatches(matches, stages);
  const stageOrder = new Map(stages.map((s) => [s.name, s.order]));
  const byRound = new Map<string, Match[]>();
  for (const m of ko) {
    const name = m.round ?? m.stage ?? "Eliminatória";
    byRound.set(name, [...(byRound.get(name) ?? []), m]);
  }
  const firstKickoff = (ms: Match[]) => ms.map((m) => m.kickoff ?? "9").sort()[0] ?? "9";
  const roundKey = (ms: Match[]) => {
    const stage = ms.find((m) => m.stage)?.stage;
    return stage !== undefined && stage !== null ? (stageOrder.get(stage) ?? 999) : 999;
  };
  const rounds: KnockoutRound[] = [...byRound.entries()]
    .sort(([, a], [, b]) => roundKey(a) - roundKey(b) || firstKickoff(a).localeCompare(firstKickoff(b)))
    .map(([name, ms]) => {
      const pairs = new Map<string, Match[]>();
      for (const m of ms) {
        const key = [m.home.id, m.away.id].sort().join("|");
        pairs.set(key, [...(pairs.get(key) ?? []), m]);
      }
      const ties = [...pairs.values()].map((legs) => buildTie(name, legs));
      ties.sort((a, b) => firstKickoff(a.legs).localeCompare(firstKickoff(b.legs)));
      return { name, ties };
    });

  // Quem aparece numa ronda seguinte passou, mesmo que a regra que o decidiu não esteja nos dados.
  for (let i = 0; i < rounds.length - 1; i += 1) {
    const later = new Set(rounds.slice(i + 1).flatMap((r) => r.ties.flatMap((t) => [t.teams[0].id, t.teams[1].id])));
    for (const tie of rounds[i]!.ties) {
      if (tie.winner) continue;
      const through = tie.teams.filter((t) => later.has(t.id));
      if (through.length === 1) {
        tie.winner = through[0]!;
        tie.decidedBy = "ronda_seguinte";
      }
    }
  }

  // Árvore: da penúltima para a primeira, cada ronda segue a ordem da ronda seguinte.
  for (let i = rounds.length - 2; i >= 0; i -= 1) {
    const next = rounds[i + 1]!.ties;
    const place = (tie: KnockoutTie): [number, number] => {
      for (let j = 0; j < next.length; j += 1) {
        const k = next[j]!.teams.findIndex((t) => t.id === tie.teams[0].id || t.id === tie.teams[1].id);
        if (k >= 0) return [j, k];
      }
      return [Number.MAX_SAFE_INTEGER, 0];
    };
    const original = new Map(rounds[i]!.ties.map((t, idx) => [t.id, idx]));
    rounds[i]!.ties.sort((a, b) => {
      const [ja, ka] = place(a);
      const [jb, kb] = place(b);
      return ja - jb || ka - kb || original.get(a.id)! - original.get(b.id)!;
    });
  }
  return rounds;
}
