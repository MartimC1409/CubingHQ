import type { Score, TrustStatus } from "./types";

/**
 * Modelo de confiança dos resultados do futebol amador (secção 3.4).
 *
 * - «Não confirmado»: há submissões, mas nenhuma das regras abaixo se cumpre.
 * - «Confirmado pela comunidade»: 3 submissões iguais de contas independentes.
 * - «Confirmado pelo clube»: submetido por um dos dois clubes do jogo.
 * - «Em disputa»: os dois clubes submeteram resultados diferentes, ou um clube contradiz
 *   um resultado já confirmado pela comunidade (decisão registada em docs/DECISOES.md).
 *   Vai para moderação.
 * - «Oficial»: confirmado por um administrador com base em fonte oficial. Prevalece sempre.
 *
 * Só «comunidade», «clube» e «oficial» contam para a classificação.
 */

export const COMMUNITY_CONFIRMATIONS_REQUIRED = 3;

export interface ResultSubmission {
  id: string;
  userId: string;
  /** Preenchido quando quem submete é representante verificado de um dos clubes do jogo. */
  clubSide: "home" | "away" | null;
  score: Score;
  submittedAt: string;
}

export interface OfficialResult {
  score: Score;
  confirmedBy: string;
  confirmedAt: string;
}

export interface TrustDecision {
  status: TrustStatus | null;
  /** Resultado a mostrar (o mais fiável disponível), ou null se não houver submissões. */
  score: Score | null;
  /** Número de versões diferentes submetidas (para avisar «2 versões submetidas»). */
  distinctVersions: number;
  /** Quantas contas independentes confirmam o resultado mostrado. */
  confirmations: number;
  countsForStandings: boolean;
  needsModeration: boolean;
}

const key = (s: Score) => `${s.home}-${s.away}`;

export function resolveTrust(
  submissions: readonly ResultSubmission[],
  official: OfficialResult | null = null,
): TrustDecision {
  const distinct = new Set(submissions.map((s) => key(s.score))).size;

  if (official) {
    return {
      status: "oficial",
      score: official.score,
      distinctVersions: distinct,
      confirmations: submissions.filter((s) => key(s.score) === key(official.score)).length,
      countsForStandings: true,
      needsModeration: false,
    };
  }

  if (submissions.length === 0) {
    return {
      status: null,
      score: null,
      distinctVersions: 0,
      confirmations: 0,
      countsForStandings: false,
      needsModeration: false,
    };
  }

  // Última submissão de cada conta: uma pessoa que corrige o seu resultado conta uma vez.
  const latestByUser = new Map<string, ResultSubmission>();
  for (const s of [...submissions].sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt))) {
    latestByUser.set(s.userId, s);
  }
  const latest = [...latestByUser.values()];

  const clubHome = latest.filter((s) => s.clubSide === "home").at(-1) ?? null;
  const clubAway = latest.filter((s) => s.clubSide === "away").at(-1) ?? null;

  // Contas independentes: quem não representa nenhum dos clubes.
  const community = latest.filter((s) => s.clubSide === null);
  const votes = new Map<string, { score: Score; count: number; lastAt: number }>();
  for (const s of community) {
    const k = key(s.score);
    const v = votes.get(k) ?? { score: s.score, count: 0, lastAt: 0 };
    v.count += 1;
    v.lastAt = Math.max(v.lastAt, Date.parse(s.submittedAt));
    votes.set(k, v);
  }
  const ranked = [...votes.values()].sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);
  const top = ranked[0] ?? null;
  const communityConfirmed =
    top !== null && top.count >= COMMUNITY_CONFIRMATIONS_REQUIRED && (ranked[1]?.count ?? 0) < top.count ? top : null;

  const dispute = (score: Score | null): TrustDecision => ({
    status: "em_disputa",
    score,
    distinctVersions: distinct,
    confirmations: score ? community.filter((s) => key(s.score) === key(score)).length : 0,
    countsForStandings: false,
    needsModeration: true,
  });

  if (clubHome && clubAway) {
    if (key(clubHome.score) !== key(clubAway.score)) return dispute(null);
  }
  const club = clubHome ?? clubAway;
  if (club) {
    if (communityConfirmed && key(communityConfirmed.score) !== key(club.score)) return dispute(null);
    return {
      status: "confirmado_clube",
      score: club.score,
      distinctVersions: distinct,
      confirmations: community.filter((s) => key(s.score) === key(club.score)).length,
      countsForStandings: true,
      needsModeration: false,
    };
  }

  if (communityConfirmed) {
    return {
      status: "confirmado_comunidade",
      score: communityConfirmed.score,
      distinctVersions: distinct,
      confirmations: communityConfirmed.count,
      countsForStandings: true,
      needsModeration: false,
    };
  }

  return {
    status: "nao_confirmado",
    score: top?.score ?? null,
    distinctVersions: distinct,
    confirmations: top?.count ?? 0,
    countsForStandings: false,
    needsModeration: false,
  };
}

export const TRUST_LABEL: Record<TrustStatus, string> = {
  nao_confirmado: "Não confirmado",
  confirmado_comunidade: "Confirmado pela comunidade",
  confirmado_clube: "Confirmado pelo clube",
  em_disputa: "Em disputa",
  oficial: "Oficial",
};

/** Só resultados confirmados (comunidade, clube ou oficial) contam para a classificação. */
export function trustCountsForStandings(status: TrustStatus | null): boolean {
  return status === "oficial" || status === "confirmado_clube" || status === "confirmado_comunidade";
}
