import { CHARACTERISTICS_MIN_MINUTES } from "./caracteristicas";
import { mainRating, type SeasonLine } from "./epoca";
import type { TeamSeasonStats } from "./equipa";
import type { PositionGroup } from "./types";

/**
 * Avisos do comparador (secção 5.6): a comparação fica sempre visível, mas diz quando é
 * pouco justa e porquê. Regras puras, testáveis.
 */

export const MAX_PLAYERS = 4;
export const MAX_TEAMS = 2;
/** Radar sobreposto: no máximo 3 séries (a paleta só passa a validação de todos os pares até 3). */
export const MAX_OVERLAY = 3;
/** Abaixo disto, as médias de equipa variam demasiado. */
export const TEAM_MIN_MATCHES = 5;

export type CompareWarningKind = "guarda-redes" | "posicoes" | "minutos" | "nivel" | "competicoes" | "epocas" | "rating" | "jogos";

export interface CompareWarning {
  kind: CompareWarningKind;
  text: string;
}

const POSITION_NAME: Record<PositionGroup, string> = { G: "guarda-redes", D: "defesa", M: "médio", A: "avançado" };

function list(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

export function playerComparisonWarnings(lines: SeasonLine[]): CompareWarning[] {
  const warnings: CompareWarning[] = [];
  const positions = [...new Set(lines.map((l) => l.position).filter((p): p is PositionGroup => p !== null))];
  if (positions.includes("G") && positions.length > 1) {
    warnings.push({ kind: "guarda-redes", text: "Um guarda-redes não se compara com jogadores de campo: as características medem coisas diferentes e não se sobrepõem." });
  } else if (positions.length > 1) {
    warnings.push({
      kind: "posicoes",
      text: `Posições diferentes (${list(positions.map((p) => POSITION_NAME[p]))}): cada percentil compara o jogador com a sua própria posição, por isso o mesmo número não quer dizer o mesmo.`,
    });
  }
  const short = lines.filter((l) => (l.summary.minutes ?? 0) < CHARACTERISTICS_MIN_MINUTES);
  if (short.length > 0) {
    warnings.push({
      kind: "minutos",
      text: `Poucos minutos: ${list(short.map((l) => `${l.player.name} (${l.summary.minutes ?? 0})`))}. Com menos de ${CHARACTERISTICS_MIN_MINUTES} minutos, os valores por 90 variam muito de jogo para jogo.`,
    });
  }
  const competitions = [...new Map(lines.map((l) => [l.competition.id, l.competition])).values()];
  if (competitions.length > 1) {
    const levels = new Set(competitions.map((c) => c.coverage));
    warnings.push({
      kind: levels.size > 1 ? "nivel" : "competicoes",
      text:
        levels.size > 1
          ? `Competições de nível diferente (${list(competitions.map((c) => c.name))}): os adversários não são comparáveis e os percentis são relativos a cada competição.`
          : `Competições diferentes (${list(competitions.map((c) => c.name))}): os percentis são relativos a cada competição.`,
    });
  }
  const seasons = new Set(lines.map((l) => l.seasonLabel ?? l.seasonId ?? ""));
  if (seasons.size > 1) warnings.push({ kind: "epocas", text: "Épocas diferentes: o contexto de cada equipa e competição mudou entre elas." });
  const kinds = new Set(lines.map((l) => mainRating(l.summary)).filter((r) => r !== null).map((r) => `${r.kind}|${r.formulaVersion ?? r.source}`));
  if (kinds.size > 1) warnings.push({ kind: "rating", text: "Ratings de tipos diferentes (da fonte e do Relvado, ou de versões diferentes): não se comparam, por isso não aparecem." });
  return warnings;
}

/** O rating só entra na tabela se todos os que o têm forem do mesmo tipo (e versão). */
export function comparableRatings(lines: SeasonLine[]): boolean {
  const ratings = lines.map((l) => mainRating(l.summary)).filter((r) => r !== null);
  return ratings.length > 0 && new Set(ratings.map((r) => `${r.kind}|${r.formulaVersion ?? r.source}`)).size === 1;
}

export function teamComparisonWarnings(stats: TeamSeasonStats[]): CompareWarning[] {
  const warnings: CompareWarning[] = [];
  const competitions = [...new Map(stats.map((s) => [s.competition.id, s.competition])).values()];
  if (competitions.length > 1) {
    const levels = new Set(competitions.map((c) => c.coverage));
    warnings.push({
      kind: levels.size > 1 ? "nivel" : "competicoes",
      text: `${levels.size > 1 ? "Competições de nível diferente" : "Competições diferentes"} (${list(competitions.map((c) => c.name))}): as posições em cada métrica são relativas a cada competição.`,
    });
  }
  const few = stats.filter((s) => s.record.total.played < TEAM_MIN_MATCHES);
  if (few.length > 0) {
    warnings.push({ kind: "jogos", text: `Poucos jogos: ${list(few.map((s) => `${s.team.shortName} (${s.record.total.played})`))}. Com menos de ${TEAM_MIN_MATCHES}, as médias mudam muito de jogo para jogo.` });
  }
  return warnings;
}

/** Posição numa métrica convertida para 0–100 (100 = 1.º da competição). */
export function rankPercentile(rank: number | null, rankOf: number): number | null {
  if (rank === null || rankOf < 2) return null;
  return Math.round(((rankOf - rank) / (rankOf - 1)) * 100);
}

/** Lê a lista de jogadores do endereço: `j=slug~competicao` repetido (competição opcional). */
export function parsePlayerParams(values: string | string[] | undefined): { slug: string; competition: string | null }[] {
  const raw = values === undefined ? [] : Array.isArray(values) ? values : [values];
  const seen = new Set<string>();
  const out: { slug: string; competition: string | null }[] = [];
  for (const value of raw) {
    const [slug, competition] = value.split("~");
    if (!slug || !/^[a-z0-9-]{1,120}$/.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, competition: competition && /^[a-z0-9-]{1,120}$/.test(competition) ? competition : null });
    if (out.length === MAX_PLAYERS) break;
  }
  return out;
}

export function playerParams(entries: { slug: string; competition: string | null }[]): string {
  return entries.map((e) => `j=${e.slug}${e.competition ? `~${e.competition}` : ""}`).join("&");
}
