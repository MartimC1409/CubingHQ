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
