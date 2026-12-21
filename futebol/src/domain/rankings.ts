import type { Appearance, SeasonLine } from "./epoca";
import type { MatchEventType, PlayerRef, PositionGroup, Rating, Score, Side, TeamRef } from "./types";

/**
 * Rankings da competição (secção 5.7): marcadores, assistências, cartões, jogos sem sofrer,
 * melhores ratings e onze da jornada. Funções puras: recebem eventos, jogos ou linhas de época
 * e não sabem de onde vêm (demonstração ou base de dados).
 */

/** Regras do onze da jornada (mostradas na página «Como calculamos»). */
export const TEAM_OF_THE_ROUND = {
  formation: { G: 1, D: 4, M: 3, A: 3 } as Record<PositionGroup, number>,
  /** Minutos mínimos no jogo: um suplente com 10 minutos não entra no onze. */
  minMinutes: 45,
};

/** Rating médio: só entra quem tem rating em pelo menos esta fração dos jogos do mais utilizado (e no mínimo 3). */
export const RATING_RANKING = { minShare: 0.4, minGames: 3, limit: 10 };

export const RANKING_LIMIT = 10;

const SCORE_EVENTS = new Set<MatchEventType>(["goal", "penalty_goal", "own_goal"]);

/**
 * Os eventos explicam o resultado inteiro: tantos golos (não anulados) como no marcador, e todos
 * com marcador conhecido (exceto autogolos). Só esses jogos entram nos rankings por jogador.
 */
export function eventsExplainScore(events: readonly Pick<RankingEvent, "type" | "cancelled" | "player">[], score: Score | null): boolean {
  if (!score) return false;
  const goals = events.filter((e) => SCORE_EVENTS.has(e.type) && !e.cancelled);
  return goals.length === score.home + score.away && goals.every((e) => e.type === "own_goal" || e.player !== null);
}

export interface RankingEvent {
  type: MatchEventType;
  side: Side;
  player: PlayerRef | null;
  assist: PlayerRef | null;
  cancelled: boolean;
  home: TeamRef;
  away: TeamRef;
  kickoff: string | null;
}

export interface RankingRow<T> {
  position: number;
  item: T;
  team: TeamRef;
  value: number;
  /** Segundo número da linha (ex.: golos de penálti, cartões vermelhos, jogos). */
  secondary: number | null;
}

interface Tally {
  player: PlayerRef;
  team: TeamRef;
  teamAt: string;
  value: number;
  secondary: number;
}

/** Posições partilhadas quando a chave de ordenação é igual. */
function ranked<T>(rows: Omit<RankingRow<T>, "position">[], key: (r: Omit<RankingRow<T>, "position">) => number[], name: (r: Omit<RankingRow<T>, "position">) => string, limit: number): RankingRow<T>[] {
  const sorted = [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return kb[i]! - ka[i]!;
    return name(a).localeCompare(name(b), "pt");
  });
  const out: RankingRow<T>[] = [];
  let position = 0;
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    if (!prev || key(prev).some((v, j) => v !== key(r)[j])) position = i + 1;
    out.push({ ...r, position });
  });
  // O corte nunca separa empatados: quem empata com o último fica.
  const last = out[limit - 1];
  return last ? out.filter((r) => r.position <= last.position) : out;
}

function tallyPlayers(events: readonly RankingEvent[], pick: (e: RankingEvent) => { player: PlayerRef; value: number; secondary: number } | null): Tally[] {
  const byPlayer = new Map<string, Tally>();
  for (const e of events) {
    if (e.cancelled) continue;
    const hit = pick(e);
    if (!hit) continue;
    const team = e.side === "home" ? e.home : e.away;
    const at = e.kickoff ?? "";
    const t = byPlayer.get(hit.player.id) ?? { player: hit.player, team, teamAt: at, value: 0, secondary: 0 };
    t.value += hit.value;
    t.secondary += hit.secondary;
    // Jogador transferido a meio da época: mostra-se a equipa do último evento.
    if (at >= t.teamAt) {
      t.team = team;
      t.teamAt = at;
    }
    byPlayer.set(hit.player.id, t);
  }
  return [...byPlayer.values()];
}

const GOALS = new Set<MatchEventType>(["goal", "penalty_goal"]);

export function scorers(events: readonly RankingEvent[], limit = RANKING_LIMIT): RankingRow<PlayerRef>[] {
  const rows = tallyPlayers(events, (e) => (GOALS.has(e.type) && e.player ? { player: e.player, value: 1, secondary: e.type === "penalty_goal" ? 1 : 0 } : null));
  return ranked(rows.map((t) => ({ item: t.player, team: t.team, value: t.value, secondary: t.secondary })), (r) => [r.value], (r) => r.item.name, limit);
}

export function assists(events: readonly RankingEvent[], limit = RANKING_LIMIT): RankingRow<PlayerRef>[] {
  const rows = tallyPlayers(events, (e) => (GOALS.has(e.type) && e.assist ? { player: e.assist, value: 1, secondary: 0 } : null));
  return ranked(rows.map((t) => ({ item: t.player, team: t.team, value: t.value, secondary: null })), (r) => [r.value], (r) => r.item.name, limit);
}

/** Cartões: amarelos em `value`, vermelhos (diretos ou por acumulação) em `secondary`. Ordena pelos amarelos e depois pelos vermelhos (a coluna principal da tabela). */
export function cards(events: readonly RankingEvent[], limit = RANKING_LIMIT): RankingRow<PlayerRef>[] {
  const rows = tallyPlayers(events, (e) => {
    if (!e.player) return null;
    if (e.type === "yellow_card") return { player: e.player, value: 1, secondary: 0 };
    if (e.type === "red_card" || e.type === "second_yellow") return { player: e.player, value: 0, secondary: 1 };
    return null;
  });
  return ranked(rows.map((t) => ({ item: t.player, team: t.team, value: t.value, secondary: t.secondary })), (r) => [r.value, r.secondary ?? 0], (r) => r.item.name, limit);
}

/** Jogos sem sofrer golos por equipa (dos resultados: existe em qualquer nível de cobertura). */
export function cleanSheets(matches: readonly { home: TeamRef; away: TeamRef; score: Score }[], limit = RANKING_LIMIT): RankingRow<TeamRef>[] {
  const byTeam = new Map<string, { team: TeamRef; clean: number; played: number }>();
  const add = (team: TeamRef, conceded: number) => {
    const t = byTeam.get(team.id) ?? { team, clean: 0, played: 0 };
    t.played += 1;
    if (conceded === 0) t.clean += 1;
    byTeam.set(team.id, t);
  };
  for (const m of matches) {
    add(m.home, m.score.away);
    add(m.away, m.score.home);
  }
  return ranked(
    // Quem nunca ficou sem sofrer não entra (uma lista de zeros não diz nada).
    [...byTeam.values()].filter((t) => t.clean > 0).map((t) => ({ item: t.team, team: t.team, value: t.clean, secondary: t.played })),
    (r) => [r.value],
    (r) => r.item.shortName,
    limit,
  );
}

export interface RatingRanking {
  kind: Rating["kind"];
  formulaVersion: string | null;
  minGames: number;
  rows: RankingRow<PlayerRef>[];
}

/**
 * Melhores ratings médios de uma competição e época. Um só tipo de rating por tabela:
 * o da fonte, se existir; senão o nosso, na versão mais recente da fórmula.
 */
export function ratingRanking(lines: readonly SeasonLine[]): RatingRanking | null {
  const all = lines.flatMap((l) => l.summary.ratings.map((r) => ({ line: l, r })));
  if (all.length === 0) return null;
  const provider = all.some((x) => x.r.kind === "fornecedor");
  const version = provider ? null : all.map((x) => x.r.formulaVersion ?? "").sort().at(-1) ?? null;
  const chosen = all.filter((x) => (provider ? x.r.kind === "fornecedor" : x.r.kind === "proprio" && (x.r.formulaVersion ?? "") === (version ?? "")));
  const maxCount = Math.max(...chosen.map((x) => x.r.count));
  const minGames = Math.max(RATING_RANKING.minGames, Math.ceil(maxCount * RATING_RANKING.minShare));
  const rows = chosen
    .filter((x) => x.r.count >= minGames)
    .map((x) => ({ item: x.line.player, team: x.line.team, value: Math.round(x.r.value * 100) / 100, secondary: x.r.count }));
  if (rows.length === 0) return null;
  return {
    kind: provider ? "fornecedor" : "proprio",
    formulaVersion: version,
    minGames,
    rows: ranked(rows, (r) => [r.value], (r) => r.item.name, RATING_RANKING.limit),
  };
}

/** Um jogo de um jogador, com o jogador (o onze precisa de saber quem é). */
export type PlayerAppearance = Appearance & { player: PlayerRef };

export type TeamOfTheRound =
  | { status: "ok"; kind: Rating["kind"]; formulaVersion: string | null; players: { position: PositionGroup; appearance: PlayerAppearance }[] }
  | { status: "indisponivel"; reason: "sem_ratings" | "tipos" | "jogadores" };

/** Onze da jornada: os melhores ratings por posição, num 4-3-3, com um só tipo de rating. */
export function teamOfTheRound(appearances: readonly PlayerAppearance[]): TeamOfTheRound {
  const eligible = appearances.filter((a) => a.rating && a.position && (a.stats.minutes ?? 0) >= TEAM_OF_THE_ROUND.minMinutes);
  if (eligible.length === 0) return { status: "indisponivel", reason: "sem_ratings" };
  const kinds = new Set(eligible.map((a) => `${a.rating!.kind}|${a.rating!.formulaVersion ?? ""}`));
  if (kinds.size > 1) return { status: "indisponivel", reason: "tipos" };
  const players: { position: PositionGroup; appearance: PlayerAppearance }[] = [];
  for (const position of ["G", "D", "M", "A"] as const) {
    const best = eligible
      .filter((a) => a.position === position)
      .sort((a, b) => b.rating!.value - a.rating!.value || (b.stats.minutes ?? 0) - (a.stats.minutes ?? 0) || a.match.id.localeCompare(b.match.id))
      .slice(0, TEAM_OF_THE_ROUND.formation[position]);
    if (best.length < TEAM_OF_THE_ROUND.formation[position]) return { status: "indisponivel", reason: "jogadores" };
    players.push(...best.map((appearance) => ({ position, appearance })));
  }
  const first = eligible[0]!.rating!;
  return { status: "ok", kind: first.kind, formulaVersion: first.formulaVersion, players };
}
