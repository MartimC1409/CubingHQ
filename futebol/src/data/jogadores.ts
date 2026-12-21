import { characteristics } from "@/domain/caracteristicas";
import { seasonLines, type Appearance, type SeasonLine } from "@/domain/epoca";
import { isFinished } from "@/domain/status";
import type { Match, MatchDetail, PlayerRef } from "@/domain/types";
import type { PlayerSeason } from "./tipos";

/**
 * Jogos de cada jogador a partir das estatísticas de jogador dos jogos terminados.
 * Usado pelo repositório em memória; em modo real a base de dados devolve o mesmo formato.
 */
export function appearancesByPlayer(matches: Match[], details: Map<string, MatchDetail>): Map<string, { player: PlayerRef; appearances: Appearance[] }> {
  const out = new Map<string, { player: PlayerRef; appearances: Appearance[] }>();
  for (const m of matches) {
    if (!isFinished(m.status)) continue;
    const detail = details.get(m.id);
    if (!detail?.players) continue;
    const starters = new Set((detail.lineups ?? []).flatMap((l) => l.starters.map((p) => p.player.id)));
    for (const p of detail.players) {
      const team = p.side === "home" ? m.home : m.away;
      const appearance: Appearance = {
        match: { id: m.id, slug: m.slug, kickoff: m.kickoff, competition: m.competition, seasonId: m.seasonId, seasonLabel: m.seasonLabel, round: m.round, matchday: m.matchday },
        team,
        opponent: p.side === "home" ? m.away : m.home,
        side: p.side,
        score: m.score,
        started: detail.lineups ? starters.has(p.player.id) : null,
        position: p.position,
        rating: p.rating,
        stats: p.stats,
      };
      const entry = out.get(p.player.id) ?? { player: p.player, appearances: [] };
      entry.appearances.push(appearance);
      out.set(p.player.id, entry);
    }
  }
  for (const entry of out.values()) entry.appearances.sort((a, b) => (b.match.kickoff ?? "").localeCompare(a.match.kickoff ?? ""));
  return out;
}

export function lineKey(line: Pick<SeasonLine, "competition" | "seasonId" | "seasonLabel">): string {
  return `${line.competition.id}|${line.seasonId ?? line.seasonLabel ?? ""}`;
}

/** Linhas de época de todos os jogadores, agrupadas por competição e época. */
export function linesByCompetition(index: Map<string, { player: PlayerRef; appearances: Appearance[] }>): Map<string, SeasonLine[]> {
  const out = new Map<string, SeasonLine[]>();
  for (const { player, appearances } of index.values()) {
    for (const line of seasonLines(player, appearances)) {
      const key = lineKey(line);
      out.set(key, [...(out.get(key) ?? []), line]);
    }
  }
  return out;
}

/** Épocas de um jogador com as respetivas características. */
export function playerSeasons(lines: SeasonLine[], groups: Map<string, SeasonLine[]>): PlayerSeason[] {
  return lines.map((line) => ({ line, characteristics: characteristics(line, groups.get(lineKey(line)) ?? [line]) }));
}
