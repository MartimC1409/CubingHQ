import { normalizeForSearch } from "./text";

/**
 * Pesquisa tolerante a acentos e gralhas, para listas em memória (modo demo e filtros locais).
 * Na base de dados real, a mesma ideia está em public.search_entities (pg_trgm + unaccent).
 */

/** Distância de edição com transposições (Damerau-Levenshtein restrita). */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const row = d[i]!;
      const prev = d[i - 1]!;
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j]!, d[i - 2]![j - 2]! + 1);
      }
    }
  }
  return d[a.length]![b.length]!;
}

/** Pontuação entre 0 e 1; 0 quando não há correspondência razoável. */
export function matchScore(query: string, ...texts: (string | null | undefined)[]): number {
  const q = normalizeForSearch(query);
  if (q.length < 2) return 0;
  let best = 0;
  for (const raw of texts) {
    if (!raw) continue;
    const text = normalizeForSearch(raw);
    if (text === q) return 1;
    if (text.startsWith(q)) best = Math.max(best, 0.95);
    else if (` ${text}`.includes(` ${q}`)) best = Math.max(best, 0.9);
    else if (text.includes(q)) best = Math.max(best, 0.8);
    const qWords = q.split(" ");
    const words = text.split(" ");
    let total = 0;
    for (const qw of qWords) {
      let wordBest = 0;
      for (const w of words) {
        if (w.startsWith(qw)) wordBest = Math.max(wordBest, qw.length >= 3 ? 0.9 : 0.6);
        const allowed = qw.length >= 8 ? 2 : qw.length >= 4 ? 1 : 0;
        const dist = editDistance(qw, w.slice(0, Math.max(qw.length + 1, w.length)));
        if (dist <= allowed) wordBest = Math.max(wordBest, 0.85 - dist * 0.1);
      }
      total += wordBest;
    }
    if (qWords.length > 0) best = Math.max(best, (total / qWords.length) * 0.95);
  }
  return best >= 0.6 ? best : 0;
}

export type HitType = "team" | "player" | "competition";

/** Grupos da pesquisa, por esta ordem (secção 5.11): equipas, jogadores e competições. */
export const HIT_GROUPS: { type: HitType; label: string }[] = [
  { type: "team", label: "Equipas" },
  { type: "player", label: "Jogadores" },
  { type: "competition", label: "Competições" },
];

/** Resultados agrupados por tipo, cada grupo pela ordem de relevância; grupos vazios ficam de fora. */
export function groupHits<T extends { type: HitType }>(hits: readonly T[], perGroup = Infinity): { type: HitType; label: string; hits: T[]; total: number }[] {
  return HIT_GROUPS.map((g) => {
    const all = hits.filter((h) => h.type === g.type);
    return { ...g, hits: all.slice(0, perGroup), total: all.length };
  }).filter((g) => g.total > 0);
}

/** Máximo de resultados por tipo: com equipas a mais, jogadores e competições não desaparecem. */
export const HITS_PER_TYPE = 10;

/** Ordena por relevância (empates por nome) e guarda no máximo `perType` resultados de cada tipo. */
export function rankHits<T extends { type: HitType; score: number; name: string }>(hits: readonly T[], perType = HITS_PER_TYPE): T[] {
  const sorted = [...hits].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt"));
  const count = new Map<HitType, number>();
  return sorted.filter((h) => {
    const n = (count.get(h.type) ?? 0) + 1;
    count.set(h.type, n);
    return n <= perType;
  });
}

export const MAX_RECENT_SEARCHES = 8;

/** Junta uma pesquisa às recentes: a mais nova à frente, sem repetidas (ignorando acentos e maiúsculas). */
export function addRecentSearch(list: readonly string[], query: string): string[] {
  const q = query.trim().slice(0, 80);
  if (normalizeForSearch(q).length < 2) return [...list];
  const key = normalizeForSearch(q);
  return [q, ...list.filter((x) => normalizeForSearch(x) !== key)].slice(0, MAX_RECENT_SEARCHES);
}
