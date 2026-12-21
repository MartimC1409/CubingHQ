import type { PlayerStatKey, PositionGroup } from "@/domain/types";

/**
 * Pesos do rating próprio (secção 6.1). Ficam aqui, separados da fórmula, para se
 * poderem rever sem tocar no código que calcula. Qualquer alteração aos pesos, à base
 * ou às regras exige uma nova versão: ratings de versões diferentes não se comparam e a
 * página «Como calculamos» mostra a versão em vigor.
 *
 * Os pesos são nossos. Não reproduzem a fórmula de nenhum outro serviço.
 */

/** Grandezas que entram na fórmula. As derivadas calculam-se a partir de duas estatísticas. */
export type RatingTerm =
  | PlayerStatKey
  | "shots_off_target"
  | "passes_missed"
  | "dribbles_failed"
  | "duels_lost"
  | "clean_sheet";

export interface RatingFormula {
  version: string;
  /** Valor de partida de qualquer jogador com dados suficientes. */
  base: number;
  /** Abaixo disto mostramos «–» (secção 6.1). */
  minMinutes: number;
  /** Limites da escala. */
  min: number;
  max: number;
  /** Sem estas estatísticas o rating não se calcula (mostra «–»). */
  required: Record<PositionGroup, PlayerStatKey[]>;
  /** Pontos por unidade de cada grandeza, por posição. Ausente = não conta. */
  weights: Record<PositionGroup, Partial<Record<RatingTerm, number>>>;
  /** Minutos mínimos para contar um jogo sem sofrer golos. */
  cleanSheetMinMinutes: number;
}

export const RATING_TERM_LABEL: Record<RatingTerm, string> = {
  minutes: "Minutos",
  goals: "Golos",
  assists: "Assistências",
  shots_total: "Remates",
  shots_on_target: "Remates à baliza",
  shots_off_target: "Remates para fora ou bloqueados",
  key_passes: "Passes para remate",
  passes_total: "Passes",
  passes_accurate: "Passes certos",
  passes_missed: "Passes falhados",
  dribbles_attempted: "Dribles tentados",
  dribbles_success: "Dribles conseguidos",
  dribbles_failed: "Dribles falhados",
  tackles: "Desarmes",
  interceptions: "Interceções",
  blocks: "Bloqueios",
  duels_total: "Duelos",
  duels_won: "Duelos ganhos",
  duels_lost: "Duelos perdidos",
  fouls_committed: "Faltas cometidas",
  fouls_drawn: "Faltas sofridas",
  yellow_cards: "Cartões amarelos",
  red_cards: "Cartões vermelhos",
  saves: "Defesas",
  goals_conceded: "Golos sofridos",
  penalties_saved: "Penáltis defendidos",
  clean_sheet: "Jogo sem sofrer golos",
};

const OUTFIELD_REQUIRED: PlayerStatKey[] = ["minutes", "goals", "assists", "passes_total", "passes_accurate", "tackles", "duels_won"];

export const RATING_V1: RatingFormula = {
  version: "1",
  base: 6.0,
  minMinutes: 15,
  min: 1,
  max: 10,
  cleanSheetMinMinutes: 60,
  required: {
    G: ["minutes", "saves", "goals_conceded"],
    D: OUTFIELD_REQUIRED,
    M: OUTFIELD_REQUIRED,
    A: OUTFIELD_REQUIRED,
  },
  weights: {
    G: {
      saves: 0.25,
      goals_conceded: -0.35,
      penalties_saved: 1.0,
      clean_sheet: 0.4,
      passes_accurate: 0.005,
      passes_missed: -0.02,
      goals: 1.2,
      assists: 0.8,
      yellow_cards: -0.3,
      red_cards: -1.5,
      fouls_committed: -0.1,
    },
    D: {
      goals: 1.1,
      assists: 0.8,
      key_passes: 0.15,
      shots_on_target: 0.1,
      shots_off_target: -0.03,
      passes_accurate: 0.008,
      passes_missed: -0.025,
      dribbles_success: 0.08,
      dribbles_failed: -0.03,
      tackles: 0.12,
      interceptions: 0.12,
      blocks: 0.1,
      duels_won: 0.05,
      duels_lost: -0.05,
      goals_conceded: -0.15,
      clean_sheet: 0.3,
      fouls_committed: -0.06,
      fouls_drawn: 0.03,
      yellow_cards: -0.3,
      red_cards: -1.5,
    },
    M: {
      goals: 1.0,
      assists: 0.75,
      key_passes: 0.15,
      shots_on_target: 0.1,
      shots_off_target: -0.03,
      passes_accurate: 0.006,
      passes_missed: -0.02,
      dribbles_success: 0.1,
      dribbles_failed: -0.03,
      tackles: 0.08,
      interceptions: 0.08,
      blocks: 0.06,
      duels_won: 0.05,
      duels_lost: -0.04,
      fouls_committed: -0.05,
      fouls_drawn: 0.03,
      yellow_cards: -0.3,
      red_cards: -1.5,
    },
    A: {
      goals: 0.9,
      assists: 0.7,
      key_passes: 0.12,
      shots_on_target: 0.15,
      shots_off_target: -0.03,
      passes_accurate: 0.006,
      passes_missed: -0.01,
      dribbles_success: 0.15,
      dribbles_failed: -0.03,
      tackles: 0.08,
      interceptions: 0.08,
      duels_won: 0.05,
      duels_lost: -0.03,
      fouls_committed: -0.05,
      fouls_drawn: 0.03,
      yellow_cards: -0.3,
      red_cards: -1.5,
    },
  },
};

/** Fórmula em vigor. */
export const RATING_FORMULA = RATING_V1;
