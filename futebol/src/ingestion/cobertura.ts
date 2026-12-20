import type { CompetitionType, CoverageLevel } from "@/domain/types";

/**
 * Cobertura de dados por competição (secções 3.2 e 3.3).
 *
 * A auditoria testa cada funcionalidade com jogos reais e guarda o resultado aqui;
 * o nível A–D calcula-se a partir do que as fontes, juntas, realmente dão.
 */

export const COVERAGE_FEATURES = [
  "calendario",
  "resultados",
  "aoVivo",
  "eventos",
  "onzes",
  "estatisticasEquipa",
  "estatisticasJogador",
  "classificacao",
  "lesoes",
  "remates",
  "xg",
] as const;

export type CoverageFeature = (typeof COVERAGE_FEATURES)[number];

export const FEATURE_LABEL: Record<CoverageFeature, string> = {
  calendario: "Calendário",
  resultados: "Resultados",
  aoVivo: "Resultado ao vivo",
  eventos: "Eventos (golos, cartões)",
  onzes: "Onzes",
  estatisticasEquipa: "Estatísticas de equipa",
  estatisticasJogador: "Estatísticas de jogador",
  classificacao: "Classificação",
  lesoes: "Lesões",
  remates: "Coordenadas de remates",
  xg: "xG",
};

/**
 * - sim: visto em jogos reais.
 * - com_atraso: existe mas chega atrasado (ex.: plano gratuito da football-data.org).
 * - parcial: só em alguns jogos ou incompleto.
 * - bloqueado: o fornecedor tem, mas o plano atual não deixa aceder.
 * - nao: pedido feito e o dado não veio.
 * - nao_testado: sem chave, sem jogo adequado ou limite da auditoria atingido.
 */
export type FeatureStatus = "sim" | "com_atraso" | "parcial" | "bloqueado" | "nao" | "nao_testado";

export interface FeatureCheck {
  status: FeatureStatus;
  evidence: string;
}

export type FeatureMap = Record<CoverageFeature, FeatureCheck>;

export const STATUS_LABEL: Record<FeatureStatus, string> = {
  sim: "sim",
  com_atraso: "com atraso",
  parcial: "parcial",
  bloqueado: "bloqueado no plano",
  nao: "não",
  nao_testado: "não testado",
};

export function emptyFeatures(evidence = "por testar"): FeatureMap {
  const out = {} as FeatureMap;
  for (const f of COVERAGE_FEATURES) out[f] = { status: "nao_testado", evidence };
  return out;
}

const RANK: Record<FeatureStatus, number> = {
  sim: 5,
  com_atraso: 4,
  parcial: 3,
  bloqueado: 2,
  nao: 1,
  nao_testado: 0,
};

/** Junta o que várias fontes dão: fica o melhor estado de cada funcionalidade. */
export function combineFeatures(maps: readonly FeatureMap[]): FeatureMap {
  const out = emptyFeatures("sem fonte");
  for (const map of maps) {
    for (const f of COVERAGE_FEATURES) {
      if (RANK[map[f].status] > RANK[out[f].status]) out[f] = map[f];
    }
  }
  return out;
}

const full = (s: FeatureStatus) => s === "sim" || s === "com_atraso";
const some = (s: FeatureStatus) => full(s) || s === "parcial";

/** Competições a eliminar não têm tabela; a exigência de classificação não se lhes aplica. */
export function needsStandings(type: CompetitionType): boolean {
  return type === "league" || type === "league_cup";
}

export interface LevelDecision {
  level: CoverageLevel | null;
  reason: string;
}

/**
 * Nível de cobertura (secção 3.3):
 * - A: eventos, onzes, estatísticas de equipa e de jogador (para ratings e comparações) e classificação.
 * - B: eventos, onzes, estatísticas de equipa e classificação.
 * - C: resultados, marcadores e cartões (eventos, mesmo que parciais) e classificação.
 * - D: só resultados (de fornecedor ou comunidade); a interface mostra resultado, classificação e origem.
 * - null: sem calendário nem resultados de nenhuma fonte → competição escondida, pronta a ativar.
 */
export function coverageLevel(features: FeatureMap, type: CompetitionType): LevelDecision {
  const s = (f: CoverageFeature) => features[f].status;
  const standingsOk = !needsStandings(type) || some(s("classificacao"));
  if (!some(s("calendario")) && !some(s("resultados"))) {
    return { level: null, reason: "Nenhuma fonte deu calendário nem resultados." };
  }
  if (full(s("eventos")) && full(s("onzes")) && full(s("estatisticasEquipa")) && full(s("estatisticasJogador")) && standingsOk) {
    return { level: "A", reason: "Eventos, onzes, estatísticas de equipa e de jogador e classificação." };
  }
  if (full(s("eventos")) && full(s("onzes")) && full(s("estatisticasEquipa")) && standingsOk) {
    return { level: "B", reason: "Eventos, onzes, estatísticas de equipa e classificação; sem estatísticas de jogador." };
  }
  if (some(s("eventos")) && standingsOk) {
    return { level: "C", reason: "Resultados com marcadores e cartões e classificação; sem onzes ou estatísticas completas." };
  }
  return { level: "D", reason: "Só resultados (e classificação, se houver); sem marcadores garantidos." };
}

export const LEVEL_LABEL: Record<CoverageLevel, string> = {
  A: "A – Completo",
  B: "B – Padrão",
  C: "C – Essencial",
  D: "D – Comunidade / mínimo",
};
