import { RATING_FORMULA, type RatingFormula, type RatingTerm } from "@/config/rating";
import type { PlayerMatchStats, PlayerStatKey, PositionGroup, Rating, Side, SourceId } from "./types";

/**
 * Rating próprio (secção 6.1): função pura e versionada. Só se usa quando a fonte não
 * dá rating; os dois tipos nunca se misturam na mesma média ou tabela.
 *
 * rating = base + Σ (quantidade × peso da posição), limitado a [min, max] e arredondado
 * a uma casa decimal. Sem minutos suficientes ou sem as estatísticas obrigatórias da
 * posição, o resultado é nulo e a interface mostra «–».
 */

type Stats = Partial<Record<PlayerStatKey, number | null>>;

export interface RatingContribution {
  term: RatingTerm;
  quantity: number;
  weight: number;
  points: number;
}

export type RatingUnavailable = "posicao" | "minutos" | "dados";

export interface OwnRatingResult {
  rating: Rating | null;
  /** Porque não há rating, quando não há. */
  unavailable: RatingUnavailable | null;
  /** Parcelas que somaram à base, pela ordem dos pesos (para explicar o número). */
  contributions: RatingContribution[];
}

function known(stats: Stats, key: PlayerStatKey): number | null {
  const value = stats[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function difference(stats: Stats, total: PlayerStatKey, part: PlayerStatKey): number | null {
  const a = known(stats, total);
  const b = known(stats, part);
  return a === null || b === null ? null : Math.max(0, a - b);
}

/** Quantidade de cada grandeza, ou null quando a fonte não a dá. */
export function ratingQuantity(term: RatingTerm, stats: Stats, formula: RatingFormula = RATING_FORMULA): number | null {
  switch (term) {
    case "shots_off_target":
      return difference(stats, "shots_total", "shots_on_target");
    case "passes_missed":
      return difference(stats, "passes_total", "passes_accurate");
    case "dribbles_failed":
      return difference(stats, "dribbles_attempted", "dribbles_success");
    case "duels_lost":
      return difference(stats, "duels_total", "duels_won");
    case "clean_sheet": {
      const conceded = known(stats, "goals_conceded");
      const minutes = known(stats, "minutes");
      if (conceded === null || minutes === null) return null;
      return conceded === 0 && minutes >= formula.cleanSheetMinMinutes ? 1 : 0;
    }
    default:
      return known(stats, term);
  }
}

export function ownRating(
  input: { position: PositionGroup | null; stats: Stats; source: SourceId },
  formula: RatingFormula = RATING_FORMULA,
): OwnRatingResult {
  const none = (unavailable: RatingUnavailable): OwnRatingResult => ({ rating: null, unavailable, contributions: [] });
  if (!input.position) return none("posicao");
  const minutes = known(input.stats, "minutes");
  if (minutes !== null && minutes < formula.minMinutes) return none("minutos");
  if (formula.required[input.position].some((key) => known(input.stats, key) === null)) return none("dados");

  const contributions: RatingContribution[] = [];
  let value = formula.base;
  for (const [term, weight] of Object.entries(formula.weights[input.position]) as [RatingTerm, number][]) {
    const quantity = ratingQuantity(term, input.stats, formula);
    if (quantity === null || quantity === 0) continue;
    const points = quantity * weight;
    contributions.push({ term, quantity, weight, points });
    value += points;
  }
  const clamped = Math.min(formula.max, Math.max(formula.min, value));
  return {
    rating: { value: Math.round(clamped * 10) / 10, kind: "proprio", source: input.source, formulaVersion: formula.version },
    unavailable: null,
    contributions,
  };
}

/**
 * Ratings de uma tabela de jogadores de um jogo. Se a fonte deu rating a algum jogador,
 * mantém-se só o da fonte (quem não o tem fica sem rating). Se não deu a nenhum,
 * calcula-se o nosso para todos. Assim, uma tabela nunca mistura os dois tipos.
 */
export function withRatings(players: PlayerMatchStats[], source: SourceId, formula: RatingFormula = RATING_FORMULA): PlayerMatchStats[] {
  if (players.some((p) => p.rating?.kind === "fornecedor")) {
    return players.map((p) => (p.rating && p.rating.kind !== "fornecedor" ? { ...p, rating: null } : p));
  }
  return players.map((p) => ({ ...p, rating: ownRating({ position: p.position, stats: p.stats, source }, formula).rating }));
}

/** Melhor jogador pelo rating, só quando não há empate no valor mais alto. */
export function bestByRating(players: PlayerMatchStats[]): { player: PlayerMatchStats["player"]; side: Side; rating: Rating } | null {
  const rated = players.filter((p): p is PlayerMatchStats & { rating: Rating } => p.rating !== null);
  if (rated.length === 0) return null;
  const top = Math.max(...rated.map((p) => p.rating.value));
  const best = rated.filter((p) => p.rating.value === top);
  if (best.length !== 1) return null;
  return { player: best[0]!.player, side: best[0]!.side, rating: best[0]!.rating };
}
