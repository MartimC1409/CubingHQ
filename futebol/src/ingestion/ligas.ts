import type { CompetitionCatalogEntry } from "@/config/competicoes";
import { normalizeForSearch } from "@/lib/text";

/**
 * Emparelhamento das ligas de um fornecedor com o catálogo (usado pela auditoria e pela
 * descoberta do worker). Só se liga automaticamente quando a correspondência é única.
 */

export function nameMatchScore(name: string, hint: string): number {
  const n = normalizeForSearch(name);
  const h = normalizeForSearch(hint);
  if (!n || !h) return 0;
  if (n === h) return 100;
  const nTokens = n.split(" ");
  const hTokens = h.split(" ");
  if (!hTokens.every((t) => nTokens.includes(t))) return 0;
  const nNums = nTokens.filter((t) => /^\d+$/.test(t));
  if (!nNums.every((t) => hTokens.includes(t))) return 0;
  return 50 + Math.round((hTokens.length / nTokens.length) * 40);
}

export interface LeagueCandidate {
  id: string;
  name: string;
  countryCode: string | null;
  seasons: string[];
}

export interface LeagueAssignment {
  slug: string;
  league: LeagueCandidate;
  score: number;
  alternatives: LeagueCandidate[];
}

/** Atribui ligas a entradas do catálogo, das correspondências mais fortes para as mais fracas. */
export function assignLeagues(entries: readonly CompetitionCatalogEntry[], leagues: readonly LeagueCandidate[]): LeagueAssignment[] {
  const pairs: { slug: string; league: LeagueCandidate; score: number }[] = [];
  for (const entry of entries) {
    if (!entry.hl) continue;
    for (const league of leagues) {
      if (entry.hl.countryCode && league.countryCode && entry.hl.countryCode !== league.countryCode) continue;
      const score = Math.max(0, ...entry.hl.names.map((h) => nameMatchScore(league.name, h)));
      if (score > 0) pairs.push({ slug: entry.slug, league, score });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.league.name.localeCompare(b.league.name));
  const taken = new Set<string>();
  const out = new Map<string, LeagueAssignment>();
  for (const pair of pairs) {
    const existing = out.get(pair.slug);
    if (existing) {
      if (pair.score === existing.score && !taken.has(pair.league.id)) existing.alternatives.push(pair.league);
      continue;
    }
    if (taken.has(pair.league.id)) continue;
    taken.add(pair.league.id);
    out.set(pair.slug, { slug: pair.slug, league: pair.league, score: pair.score, alternatives: [] });
  }
  return [...out.values()];
}

