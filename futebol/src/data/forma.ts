import type { FormResult, Lineup, LineupPlayer, Match, MatchEvent } from "@/domain/types";
import type { TeamForm } from "./tipos";

/** Resultado de um jogo terminado do ponto de vista de uma equipa (vencedor da fonte; sem ele, o resultado). */
export function resultFor(teamId: string, m: Match): FormResult | null {
  const side = m.home.id === teamId ? "home" : m.away.id === teamId ? "away" : null;
  if (!side) return null;
  let winner = m.winner;
  if (!winner && m.score) winner = m.score.home === m.score.away ? "draw" : m.score.home > m.score.away ? "home" : "away";
  if (!winner) return null;
  if (winner === "draw") return "E";
  return winner === side ? "V" : "D";
}

/** Forma a partir de jogos terminados já ordenados do mais recente para o mais antigo. */
export function teamForm(teamId: string, matches: Match[]): TeamForm {
  const pairs = matches
    .map((m) => ({ m, r: resultFor(teamId, m) }))
    .filter((x): x is { m: Match; r: FormResult } => x.r !== null)
    .slice(0, 5);
  return { results: pairs.map((x) => x.r), matches: pairs.map((x) => x.m) };
}

/**
 * Golos, cartões e substituições de cada jogador do onze, a partir dos eventos do jogo.
 * Só se preenche o que os eventos mostram: um jogador sem eventos fica com null (desconhecido ou nenhum),
 * nunca com 0 inventado, porque a fonte dos eventos pode escrever o nome de outra forma.
 */
export function enrichLineups(lineups: Lineup[] | null, events: MatchEvent[] | null): Lineup[] | null {
  if (!lineups || !events || events.length === 0) return lineups;
  const valid = events.filter((e) => !e.cancelled);
  const count = (id: string, types: MatchEvent["type"][]) => valid.filter((e) => e.player?.id === id && types.includes(e.type)).length || null;
  const enrich = (p: LineupPlayer): LineupPlayer => {
    const id = p.player.id;
    const subIn = valid.find((e) => e.type === "substitution" && e.player?.id === id);
    const subOut = valid.find((e) => e.type === "substitution" && e.playerOut?.id === id);
    return {
      ...p,
      goals: p.goals ?? count(id, ["goal", "penalty_goal"]),
      yellowCards: p.yellowCards ?? count(id, ["yellow_card", "second_yellow"]),
      redCards: p.redCards ?? count(id, ["red_card", "second_yellow"]),
      subbedInAt: p.subbedInAt ?? subIn?.minute ?? null,
      subbedOutAt: p.subbedOutAt ?? subOut?.minute ?? null,
    };
  };
  return lineups.map((l) => ({ ...l, starters: l.starters.map(enrich), substitutes: l.substitutes.map(enrich) }));
}
