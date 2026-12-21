import type { PlayerStatKey, TeamStatKey } from "@/domain/types";

/** Grupos e nomes das estatísticas de equipa (secção 5.3), em português de Portugal. */
export const TEAM_STAT_GROUPS: { title: string; stats: { key: TeamStatKey; label: string; unit?: "%" }[] }[] = [
  {
    title: "Ataque",
    stats: [
      { key: "xg", label: "Golos esperados (xG)" },
      { key: "shots_total", label: "Remates" },
      { key: "shots_on_target", label: "Remates à baliza" },
      { key: "shots_off_target", label: "Remates para fora" },
      { key: "shots_blocked", label: "Remates bloqueados" },
      { key: "big_chances", label: "Grandes oportunidades" },
      { key: "corners", label: "Cantos" },
      { key: "offsides", label: "Foras de jogo" },
    ],
  },
  {
    title: "Passe",
    stats: [
      { key: "possession", label: "Posse de bola", unit: "%" },
      { key: "passes_total", label: "Passes" },
      { key: "passes_accurate", label: "Passes certos" },
      { key: "pass_accuracy", label: "Precisão de passe", unit: "%" },
      { key: "crosses", label: "Cruzamentos" },
    ],
  },
  {
    title: "Duelos",
    stats: [
      { key: "duels_won", label: "Duelos ganhos" },
      { key: "aerials_won", label: "Duelos aéreos ganhos" },
      { key: "dribbles_success", label: "Dribles bem-sucedidos" },
    ],
  },
  {
    title: "Defesa",
    stats: [
      { key: "tackles", label: "Desarmes" },
      { key: "interceptions", label: "Interceções" },
      { key: "clearances", label: "Alívios" },
    ],
  },
  { title: "Guarda-redes", stats: [{ key: "saves", label: "Defesas" }] },
  {
    title: "Disciplina",
    stats: [
      { key: "fouls", label: "Faltas" },
      { key: "yellow_cards", label: "Cartões amarelos" },
      { key: "red_cards", label: "Cartões vermelhos" },
    ],
  },
];

export const PLAYER_STAT_COLUMNS: { key: PlayerStatKey; label: string; short: string }[] = [
  { key: "minutes", label: "Minutos", short: "Min." },
  { key: "goals", label: "Golos", short: "Golos" },
  { key: "assists", label: "Assistências", short: "Assist." },
  { key: "shots_total", label: "Remates", short: "Rem." },
  { key: "key_passes", label: "Passes para remate", short: "P. rem." },
  { key: "passes_accurate", label: "Passes certos", short: "Passes" },
  { key: "tackles", label: "Desarmes", short: "Desar." },
  { key: "duels_won", label: "Duelos ganhos", short: "Duelos" },
  { key: "saves", label: "Defesas", short: "Def." },
];

export const POSITION_LABEL: Record<"G" | "D" | "M" | "A", { short: string; long: string }> = {
  G: { short: "GR", long: "Guarda-redes" },
  D: { short: "D", long: "Defesa" },
  M: { short: "M", long: "Médio" },
  A: { short: "A", long: "Avançado" },
};

export const PLAYER_STAT_LABEL: Record<PlayerStatKey, string> = {
  minutes: "Minutos",
  goals: "Golos",
  assists: "Assistências",
  shots_total: "Remates",
  shots_on_target: "Remates à baliza",
  key_passes: "Passes para remate",
  passes_total: "Passes",
  passes_accurate: "Passes certos",
  dribbles_attempted: "Dribles tentados",
  dribbles_success: "Dribles conseguidos",
  tackles: "Desarmes",
  interceptions: "Interceções",
  blocks: "Bloqueios",
  duels_total: "Duelos",
  duels_won: "Duelos ganhos",
  fouls_committed: "Faltas cometidas",
  fouls_drawn: "Faltas sofridas",
  yellow_cards: "Cartões amarelos",
  red_cards: "Cartões vermelhos",
  saves: "Defesas",
  goals_conceded: "Golos sofridos",
  penalties_saved: "Penáltis defendidos",
};

/** Linha da tabela de estatísticas da época: uma estatística (que muda com o modo) ou uma taxa. */
export type PlayerStatRow =
  | { kind: "stat"; key: PlayerStatKey }
  | { kind: "pct"; label: string; part: PlayerStatKey; whole: PlayerStatKey }
  | { kind: "savePct" }
  | { kind: "cleanSheets" };

export const PLAYER_STAT_GROUPS: { title: string; keeper?: boolean; outfield?: boolean; rows: PlayerStatRow[] }[] = [
  {
    title: "Guarda-redes",
    keeper: true,
    rows: [{ kind: "stat", key: "saves" }, { kind: "savePct" }, { kind: "stat", key: "goals_conceded" }, { kind: "cleanSheets" }, { kind: "stat", key: "penalties_saved" }],
  },
  {
    title: "Ataque",
    outfield: true,
    rows: [
      { kind: "stat", key: "goals" },
      { kind: "stat", key: "shots_total" },
      { kind: "stat", key: "shots_on_target" },
      { kind: "pct", label: "Taxa de conversão", part: "goals", whole: "shots_total" },
    ],
  },
  { title: "Criação", outfield: true, rows: [{ kind: "stat", key: "assists" }, { kind: "stat", key: "key_passes" }] },
  {
    title: "Passe",
    rows: [{ kind: "stat", key: "passes_total" }, { kind: "stat", key: "passes_accurate" }, { kind: "pct", label: "Precisão de passe", part: "passes_accurate", whole: "passes_total" }],
  },
  {
    title: "Drible",
    outfield: true,
    rows: [{ kind: "stat", key: "dribbles_attempted" }, { kind: "stat", key: "dribbles_success" }, { kind: "pct", label: "Sucesso no drible", part: "dribbles_success", whole: "dribbles_attempted" }],
  },
  { title: "Defesa", outfield: true, rows: [{ kind: "stat", key: "tackles" }, { kind: "stat", key: "interceptions" }, { kind: "stat", key: "blocks" }] },
  {
    title: "Duelos",
    outfield: true,
    rows: [{ kind: "stat", key: "duels_total" }, { kind: "stat", key: "duels_won" }, { kind: "pct", label: "Duelos ganhos (%)", part: "duels_won", whole: "duels_total" }],
  },
  {
    title: "Disciplina",
    rows: [{ kind: "stat", key: "fouls_committed" }, { kind: "stat", key: "fouls_drawn" }, { kind: "stat", key: "yellow_cards" }, { kind: "stat", key: "red_cards" }],
  },
];
