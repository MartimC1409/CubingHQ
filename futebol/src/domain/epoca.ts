import { RATING_FORMULA } from "@/config/rating";
import type { CompetitionRef, PlayerRef, PlayerStatKey, PositionGroup, Rating, Score, Side, TeamRef } from "./types";

/**
 * Agregação da época de um jogador a partir dos jogos (jogo a jogo → época).
 *
 * Regras:
 * - Um total só existe se todos os jogos tiverem essa estatística. Se faltar num jogo,
 *   o total fica desconhecido (null) em vez de mostrar um número por baixo.
 * - Médias de rating por tipo: o da fonte e o nosso nunca entram na mesma média.
 * - «Por 90» só a partir de 90 minutos jogados; antes disso o número engana.
 */

type Stats = Partial<Record<PlayerStatKey, number | null>>;

export const PLAYER_STAT_KEYS: PlayerStatKey[] = [
  "minutes",
  "goals",
  "assists",
  "shots_total",
  "shots_on_target",
  "key_passes",
  "passes_total",
  "passes_accurate",
  "dribbles_attempted",
  "dribbles_success",
  "tackles",
  "interceptions",
  "blocks",
  "duels_total",
  "duels_won",
  "fouls_committed",
  "fouls_drawn",
  "yellow_cards",
  "red_cards",
  "saves",
  "goals_conceded",
  "penalties_saved",
];

/** Minutos mínimos para mostrar valores «por 90». */
export const PER90_MIN_MINUTES = 90;

export interface AppearanceMatch {
  id: string;
  slug: string;
  kickoff: string | null;
  competition: CompetitionRef;
  seasonId: string | null;
  seasonLabel: string | null;
  round: string | null;
  matchday: number | null;
}

/** Um jogo de um jogador, já terminado. */
export interface Appearance {
  match: AppearanceMatch;
  team: TeamRef;
  opponent: TeamRef;
  side: Side;
  /** Resultado do jogo (casa–fora). */
  score: Score | null;
  /** Titular; null quando a fonte não diz. */
  started: boolean | null;
  position: PositionGroup | null;
  rating: Rating | null;
  stats: Stats;
}

export interface RatingAverage {
  kind: Rating["kind"];
  source: Rating["source"];
  formulaVersion: string | null;
  value: number;
  count: number;
}

export interface SeasonSummary {
  appearances: number;
  starts: number | null;
  minutes: number | null;
  totals: Partial<Record<PlayerStatKey, number | null>>;
  /** Jogos com pelo menos 60 minutos sem sofrer golos (só com golos sofridos conhecidos). */
  cleanSheets: number | null;
  /** Uma média por tipo de rating; nunca misturadas. */
  ratings: RatingAverage[];
  /** Último jogo considerado (para «dados até»). */
  lastMatchAt: string | null;
}

function ratingGroupKey(r: Rating): string {
  return r.kind === "fornecedor" ? `fornecedor|${r.source}` : `proprio|${r.formulaVersion ?? ""}`;
}

export function averageRatings(ratings: Rating[]): RatingAverage[] {
  const groups = new Map<string, { sample: Rating; sum: number; count: number }>();
  for (const r of ratings) {
    const key = ratingGroupKey(r);
    const g = groups.get(key) ?? { sample: r, sum: 0, count: 0 };
    g.sum += r.value;
    g.count += 1;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({
      kind: g.sample.kind,
      source: g.sample.source,
      formulaVersion: g.sample.kind === "proprio" ? g.sample.formulaVersion : null,
      value: Math.round((g.sum / g.count) * 100) / 100,
      count: g.count,
    }))
    .sort((a, b) => b.count - a.count || (a.kind === "fornecedor" ? -1 : 1));
}

/** O rating a mostrar: o tipo com mais jogos (em empate, o da fonte). */
export function mainRating(summary: SeasonSummary): RatingAverage | null {
  return summary.ratings[0] ?? null;
}

function sumKnown(appearances: Appearance[], read: (a: Appearance) => number | null | undefined): number | null {
  let total = 0;
  for (const a of appearances) {
    const v = read(a);
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    total += v;
  }
  return total;
}

export function summarize(appearances: Appearance[]): SeasonSummary {
  const totals: SeasonSummary["totals"] = {};
  for (const key of PLAYER_STAT_KEYS) totals[key] = appearances.length === 0 ? null : sumKnown(appearances, (a) => a.stats[key]);
  const startsKnown = appearances.every((a) => a.started !== null);
  const cleanSheets = appearances.every((a) => typeof a.stats.goals_conceded === "number" && typeof a.stats.minutes === "number")
    ? appearances.filter((a) => a.stats.goals_conceded === 0 && (a.stats.minutes ?? 0) >= RATING_FORMULA.cleanSheetMinMinutes).length
    : null;
  const kickoffs = appearances.map((a) => a.match.kickoff).filter((k): k is string => k !== null).sort();
  return {
    appearances: appearances.length,
    starts: startsKnown ? appearances.filter((a) => a.started).length : null,
    minutes: totals.minutes ?? null,
    totals,
    cleanSheets: appearances.length === 0 ? null : cleanSheets,
    ratings: averageRatings(appearances.map((a) => a.rating).filter((r): r is Rating => r !== null)),
    lastMatchAt: kickoffs.at(-1) ?? null,
  };
}

export type StatMode = "total" | "jogo" | "90";

export const STAT_MODE_LABEL: Record<StatMode, string> = { total: "Total", jogo: "Por jogo", "90": "Por 90 min" };

/** Ordem dos modos na interface (as chaves de objeto numéricas passariam à frente). */
export const STAT_MODES: StatMode[] = ["total", "jogo", "90"];

/** Valor de uma estatística no modo pedido, ou null quando não se pode calcular com honestidade. */
export function statValue(summary: SeasonSummary, key: PlayerStatKey, mode: StatMode): number | null {
  const total = summary.totals[key] ?? null;
  if (total === null) return null;
  if (mode === "total") return total;
  if (mode === "jogo") return summary.appearances > 0 ? total / summary.appearances : null;
  if (key === "minutes") return null;
  const minutes = summary.minutes;
  return minutes !== null && minutes >= PER90_MIN_MINUTES ? (total / minutes) * 90 : null;
}

/** Percentagem (0–100) de duas estatísticas, ou null sem denominador. */
export function percentage(summary: SeasonSummary, part: PlayerStatKey, whole: PlayerStatKey): number | null {
  const a = summary.totals[part] ?? null;
  const b = summary.totals[whole] ?? null;
  if (a === null || b === null || b <= 0) return null;
  return (a / b) * 100;
}

/** Percentagem de defesas: defesas / (defesas + golos sofridos). */
export function savePercentage(summary: SeasonSummary): number | null {
  const saves = summary.totals.saves ?? null;
  const conceded = summary.totals.goals_conceded ?? null;
  if (saves === null || conceded === null || saves + conceded === 0) return null;
  return (saves / (saves + conceded)) * 100;
}

/** Uma linha por competição e época: a base das características e do comparador. */
export interface SeasonLine {
  player: PlayerRef;
  /** Equipa do último jogo nesta competição. */
  team: TeamRef;
  competition: CompetitionRef;
  seasonId: string | null;
  seasonLabel: string | null;
  /** Posição mais frequente nesta competição. */
  position: PositionGroup | null;
  summary: SeasonSummary;
}

function mostFrequent<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: T | null = null;
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

function byKickoff(a: Appearance, b: Appearance): number {
  return (a.match.kickoff ?? "").localeCompare(b.match.kickoff ?? "") || a.match.id.localeCompare(b.match.id);
}

/** Agrupa os jogos de um jogador por competição e época (mais recentes primeiro). */
export function seasonLines(player: PlayerRef, appearances: Appearance[], fallbackPosition: PositionGroup | null = null): SeasonLine[] {
  const groups = new Map<string, Appearance[]>();
  for (const a of appearances) {
    const key = `${a.match.competition.id}|${a.match.seasonId ?? a.match.seasonLabel ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()]
    .map((list) => {
      const sorted = [...list].sort(byKickoff);
      const last = sorted.at(-1)!;
      return {
        player,
        team: last.team,
        competition: last.match.competition,
        seasonId: last.match.seasonId,
        seasonLabel: last.match.seasonLabel,
        position: mostFrequent(sorted.map((a) => a.position).filter((p): p is PositionGroup => p !== null)) ?? fallbackPosition,
        summary: summarize(sorted),
      };
    })
    .sort((a, b) => (b.summary.lastMatchAt ?? "").localeCompare(a.summary.lastMatchAt ?? ""));
}

/** Últimos N ratings do tipo principal, do mais antigo para o mais recente. */
export function ratingTrend(appearances: Appearance[], kind: RatingAverage | null, limit = 10): { appearance: Appearance; value: number }[] {
  if (!kind) return [];
  return [...appearances]
    .sort(byKickoff)
    .filter((a) => a.rating !== null && ratingGroupKey(a.rating) === ratingGroupKey({ kind: kind.kind, source: kind.source, formulaVersion: kind.formulaVersion, value: 0 }))
    .slice(-limit)
    .map((a) => ({ appearance: a, value: a.rating!.value }));
}
