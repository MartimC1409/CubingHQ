import type { Match } from "./types";

/**
 * Junta uma atualização da lista de jogos à versão atual (secção 8.6):
 * - ignora jogos cuja versão recebida é mais antiga do que a que já temos;
 * - deteta mudanças de resultado (golo ou golo anulado) para destacar e anunciar uma só vez.
 */
export interface MergeResult {
  matches: Match[];
  changed: string[];
  messages: string[];
}

const scoreKey = (m: Match) => (m.score ? `${m.score.home}-${m.score.away}` : "");
const total = (m: Match) => (m.score ? m.score.home + m.score.away : 0);

export function mergeMatches(current: readonly Match[], incoming: readonly Match[], announced: Set<string>): MergeResult {
  const byId = new Map(current.map((m) => [m.id, m]));
  const changed: string[] = [];
  const messages: string[] = [];
  const matches = incoming.map((next) => {
    const old = byId.get(next.id);
    if (old && old.version > next.version) return old;
    if (old && next.score && scoreKey(old) !== scoreKey(next)) {
      const key = `${next.id}:${scoreKey(next)}`;
      if (!announced.has(key)) {
        announced.add(key);
        changed.push(next.id);
        const line = `${next.home.shortName} ${next.score.home}–${next.score.away} ${next.away.shortName}`;
        messages.push(total(next) > total(old) ? `Golo! ${line}` : `Golo anulado. ${line}`);
      }
    }
    return next;
  });
  return { matches, changed, messages };
}
