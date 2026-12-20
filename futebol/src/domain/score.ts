import type { DecidedBy, Match, MatchEvent, Score, Side } from "./types";

/**
 * Convenções dos eventos (válidas para todos os adaptadores):
 * - Em golos (`goal`, `own_goal`, `penalty_goal`), `side` é a equipa a quem o golo CONTA.
 *   Num autogolo, o `player` é da equipa adversária de `side`.
 * - Em cartões e substituições, `side` é a equipa do jogador.
 * - No desempate por penáltis (`shootout_*`), `side` é a equipa de quem bate.
 * - Eventos com `cancelled: true` (ex.: golo anulado pelo VAR) nunca contam.
 */

const GOAL_TYPES = new Set(["goal", "own_goal", "penalty_goal"]);

export function isGoalEvent(e: Pick<MatchEvent, "type" | "cancelled">): boolean {
  return !e.cancelled && GOAL_TYPES.has(e.type);
}

/** Resultado do jogo a partir dos eventos. Penáltis falhados e o desempate não contam. */
export function scoreFromEvents(events: readonly Pick<MatchEvent, "type" | "cancelled" | "side">[]): Score {
  const score: Score = { home: 0, away: 0 };
  for (const e of events) {
    if (isGoalEvent(e)) score[e.side] += 1;
  }
  return score;
}

/** Resultado do desempate por penáltis a partir dos eventos, ou null se não houve. */
export function shootoutFromEvents(
  events: readonly Pick<MatchEvent, "type" | "cancelled" | "side">[],
): Score | null {
  let any = false;
  const score: Score = { home: 0, away: 0 };
  for (const e of events) {
    if (e.cancelled) continue;
    if (e.type === "shootout_scored") {
      score[e.side] += 1;
      any = true;
    } else if (e.type === "shootout_missed") {
      any = true;
    }
  }
  return any ? score : null;
}

/** Cartões vermelhos por equipa (vermelho direto ou segundo amarelo). */
export function redCardsFromEvents(
  events: readonly Pick<MatchEvent, "type" | "cancelled" | "side">[],
): { home: number; away: number } {
  const red = { home: 0, away: 0 };
  for (const e of events) {
    if (e.cancelled) continue;
    if (e.type === "red_card" || e.type === "second_yellow") red[e.side] += 1;
  }
  return red;
}

/**
 * Vencedor de um jogo terminado. Num desempate por penáltis o resultado do jogo é
 * empate e o vencedor sai do desempate.
 */
export function winnerOf(score: Score | null, penalties: Score | null): Side | "draw" | null {
  if (!score) return null;
  if (score.home > score.away) return "home";
  if (score.away > score.home) return "away";
  if (penalties) {
    if (penalties.home > penalties.away) return "home";
    if (penalties.away > penalties.home) return "away";
  }
  return "draw";
}

export function decidedByFrom(input: {
  extraTimePlayed: boolean;
  penalties: Score | null;
}): DecidedBy {
  if (input.penalties) return "penalties";
  if (input.extraTimePlayed) return "extra_time";
  return "regular";
}

/**
 * Agregado de uma eliminatória a duas mãos, do ponto de vista do jogo da 2.ª mão
 * (home/away da 2.ª mão). Os golos do prolongamento contam; o desempate por penáltis não.
 * Não se aplica nenhuma regra de golos fora: essa regra varia por competição e época,
 * por isso o vencedor da eliminatória vem sempre da fonte ou do desempate.
 */
export function aggregateForSecondLeg(
  firstLeg: Pick<Match, "home" | "away" | "score">,
  secondLeg: Pick<Match, "home" | "away" | "score">,
): Score | null {
  if (!firstLeg.score || !secondLeg.score) return null;
  const sameOrientation = firstLeg.home.id === secondLeg.home.id && firstLeg.away.id === secondLeg.away.id;
  const swapped = firstLeg.home.id === secondLeg.away.id && firstLeg.away.id === secondLeg.home.id;
  if (!sameOrientation && !swapped) {
    throw new Error("As duas mãos não são entre as mesmas equipas");
  }
  const first = swapped ? { home: firstLeg.score.away, away: firstLeg.score.home } : firstLeg.score;
  return { home: first.home + secondLeg.score.home, away: first.away + secondLeg.score.away };
}

export function formatScore(score: Score | null): string {
  return score ? `${score.home}–${score.away}` : "–";
}
