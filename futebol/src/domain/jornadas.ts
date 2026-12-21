import { slugify } from "@/lib/text";
import { isLive } from "./status";
import type { Match } from "./types";

export interface MatchRound {
  /** Chave estável para o endereço (?jornada=fase-de-liga-jornada-3). */
  key: string;
  label: string;
  matches: Match[];
  /** Jogos por grupo, quando a jornada junta vários grupos ou séries. */
  groups: { group: string | null; matches: Match[] }[];
}

/**
 * Jornadas e eliminatórias de uma competição, por ordem cronológica. Com várias fases, o nome
 * leva a fase à frente («1.ª fase · Jornada 3»), exceto quando a ronda já é a fase («Play-off»).
 */
export function matchRounds(matches: readonly Match[]): MatchRound[] {
  const stages = new Set(matches.map((m) => m.stage ?? ""));
  const labelOf = (m: Match) => {
    const round = m.round ?? m.stage ?? "Outros jogos";
    return stages.size > 1 && m.stage && round !== m.stage ? `${m.stage} · ${round}` : round;
  };
  const byLabel = new Map<string, { first: string; matches: Match[] }>();
  for (const m of matches) {
    const label = labelOf(m);
    const r = byLabel.get(label) ?? { first: "9", matches: [] };
    r.matches.push(m);
    if (m.kickoff && m.kickoff < r.first) r.first = m.kickoff;
    byLabel.set(label, r);
  }
  const used = new Set<string>();
  return [...byLabel.entries()]
    .sort(([, a], [, b]) => a.first.localeCompare(b.first))
    .map(([label, r]) => {
      const sorted = [...r.matches].sort((a, b) => (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9") || a.id.localeCompare(b.id));
      const groups = [...new Set(sorted.map((m) => m.group))].map((group) => ({ group, matches: sorted.filter((m) => m.group === group) }));
      let key = slugify(label) || "jogos";
      while (used.has(key)) key = `${key}-2`;
      used.add(key);
      return { key, label, matches: sorted, groups };
    });
}

/** Jornada a mostrar por omissão: a que tem jogos ao vivo, senão a próxima por jogar, senão a última. */
export function defaultRound(rounds: readonly MatchRound[]): MatchRound | null {
  return (
    rounds.find((r) => r.matches.some((m) => isLive(m.status))) ??
    rounds.find((r) => r.matches.some((m) => m.status === "scheduled" || m.status === "time_tbd")) ??
    rounds.at(-1) ??
    null
  );
}
