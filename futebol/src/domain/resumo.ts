import { formatDecimal, minuteLabel } from "./formato";
import { isFinished, isLive, liveClockLabel } from "./status";
import { TRUST_LABEL } from "./trust";
import type { MatchDetail, MatchEvent } from "./types";

/**
 * Resumo factual do jogo, gerado só a partir dos dados (secção 5.3): sem opiniões,
 * sem adjetivos, sem inventar nada que não esteja nos eventos.
 */

function goalText(e: MatchEvent): string {
  const name = e.player?.shortName ?? e.player?.name ?? "jogador por identificar";
  const extra = e.type === "own_goal" ? ", autogolo" : e.type === "penalty_goal" ? ", g.p." : "";
  return `${name} (${minuteLabel(e.minute, e.addedTime)}${extra})`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

export function factualSummary(detail: MatchDetail): string | null {
  const { match, events } = detail;
  if (!match.score) return null;
  const home = match.home.shortName;
  const away = match.away.shortName;
  const { home: h, away: a } = match.score;
  const sentences: string[] = [];

  if (isLive(match.status)) {
    sentences.push(`${home} ${h}–${a} ${away}, ${liveClockLabel(match)}.`);
  } else if (isFinished(match.status)) {
    if (match.status === "awarded") {
      sentences.push(`Resultado de ${h}–${a} atribuído na secretaria.`);
    } else if (h === a) {
      sentences.push(`${home} e ${away} empataram a ${h}–${a}${match.decidedBy === "extra_time" || match.decidedBy === "penalties" ? " no fim do prolongamento" : ""}.`);
    } else {
      const [winner, loser, wg, lg] = h > a ? [home, away, h, a] : [away, home, a, h];
      sentences.push(`${winner} venceu ${loser} por ${wg}–${lg}${match.decidedBy === "extra_time" ? " após prolongamento" : ""}.`);
    }
    if (match.aggregate) sentences.push(`No agregado ficou ${match.aggregate.home}–${match.aggregate.away}.`);
    if (match.penalties) {
      const shootoutWinner = match.penalties.home > match.penalties.away ? home : away;
      sentences.push(`${shootoutWinner} venceu o desempate por penáltis por ${Math.max(match.penalties.home, match.penalties.away)}–${Math.min(match.penalties.home, match.penalties.away)}.`);
    }
  } else {
    return null;
  }

  const valid = (events ?? []).filter((e) => !e.cancelled);
  const goals = valid.filter((e) => e.type === "goal" || e.type === "own_goal" || e.type === "penalty_goal");
  const perTeam = (["home", "away"] as const)
    .map((side) => {
      const own = goals.filter((g) => g.side === side);
      return own.length > 0 ? `${side === "home" ? home : away} — ${list(own.map(goalText))}` : null;
    })
    .filter((x): x is string => x !== null);
  if (perTeam.length > 0) sentences.push(`Golos: ${perTeam.join("; ")}.`);
  const reds = valid.filter((e) => e.type === "red_card" || e.type === "second_yellow");
  if (reds.length > 0) sentences.push(`${reds.length === 1 ? "Expulsão" : "Expulsões"}: ${list(reds.map((e) => `${e.player?.shortName ?? e.player?.name ?? "jogador por identificar"} (${minuteLabel(e.minute, e.addedTime)})`))}.`);
  const disallowed = (events ?? []).filter((e) => e.cancelled && (e.type === "goal" || e.type === "penalty_goal" || e.type === "own_goal"));
  if (disallowed.length > 0) sentences.push(`${disallowed.length === 1 ? "Um golo foi anulado" : `${disallowed.length} golos foram anulados`}.`);
  if (detail.bestPlayer && isFinished(match.status)) {
    sentences.push(`Melhor em campo: ${detail.bestPlayer.player.name} (${formatDecimal(detail.bestPlayer.rating.value)}).`);
  }
  if (match.trust && match.trust !== "oficial") sentences.push(`Estado do resultado: ${TRUST_LABEL[match.trust].toLowerCase()}.`);
  return sentences.join(" ");
}
