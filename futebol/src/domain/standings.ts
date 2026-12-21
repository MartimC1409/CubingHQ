import type { FormResult, Score, StandingRow, TeamRef } from "./types";

/**
 * Cálculo de classificações (usado nos distritais, na classificação ao vivo
 * e para comparar com a classificação oficial).
 *
 * Nada aqui está fixo para uma competição: pontos, critérios de desempate,
 * resultado atribuído na secretaria, deduções e pontos transportados vêm
 * da configuração de cada competição e época (guardada na base de dados).
 */

export type Tiebreaker =
  | "goal_difference"
  | "goals_for"
  | "wins"
  | "away_goals_for"
  | "fewer_goals_against"
  | "h2h_points"
  | "h2h_goal_difference"
  | "h2h_goals_for"
  | "h2h_away_goals_for";

export interface StandingsRules {
  points: { win: number; draw: number; loss: number };
  /** Critérios por ordem, aplicados depois dos pontos. */
  tiebreakers: Tiebreaker[];
  /**
   * Se verdadeiro, quando um subconjunto das equipas empatadas continua empatado depois
   * dos critérios de confronto direto, esses critérios voltam a aplicar-se só a esse
   * subconjunto (prática UEFA). Confirmar no regulamento de cada competição.
   */
  reapplyHeadToHead: boolean;
  /** Número de jogos na forma recente. */
  formLength: number;
}

/**
 * Regras genéricas para competições sem regulamento confirmado. São um ponto de partida,
 * não um facto: cada competição deve ter as suas regras confirmadas no backoffice.
 */
export const GENERIC_RULES: StandingsRules = {
  points: { win: 3, draw: 1, loss: 0 },
  tiebreakers: ["h2h_points", "h2h_goal_difference", "h2h_goals_for", "goal_difference", "goals_for"],
  reapplyHeadToHead: true,
  formLength: 5,
};

export interface StandingsMatch {
  id: string;
  homeId: string;
  awayId: string;
  /** Início em UTC: ordena a forma recente. */
  kickoff: string;
  /** Golos do jogo (sem desempate por penáltis). */
  score: Score;
  /** Verdadeiro se o resultado foi atribuído (derrota na secretaria ou falta de comparência). */
  awarded?: boolean;
}

export interface PointsAdjustment {
  teamId: string;
  /** Negativo para dedução de pontos, positivo para pontos transportados de uma fase anterior. */
  points: number;
  reason: string;
}

interface Totals {
  team: TeamRef;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  awayGoalsFor: number;
  points: number;
  adjustment: number;
  notes: string[];
  results: { kickoff: string; result: FormResult }[];
}

function emptyTotals(team: TeamRef): Totals {
  return {
    team,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    awayGoalsFor: 0,
    points: 0,
    adjustment: 0,
    notes: [],
    results: [],
  };
}

function accumulate(
  totals: Map<string, Totals>,
  matches: readonly StandingsMatch[],
  rules: StandingsRules,
  onlyTeams?: ReadonlySet<string>,
): void {
  for (const m of matches) {
    if (onlyTeams && (!onlyTeams.has(m.homeId) || !onlyTeams.has(m.awayId))) continue;
    const home = totals.get(m.homeId);
    const away = totals.get(m.awayId);
    if (!home || !away) continue;
    const { home: hg, away: ag } = m.score;
    home.played += 1;
    away.played += 1;
    home.goalsFor += hg;
    home.goalsAgainst += ag;
    away.goalsFor += ag;
    away.goalsAgainst += hg;
    away.awayGoalsFor += ag;
    if (hg > ag) {
      home.won += 1;
      away.lost += 1;
      home.points += rules.points.win;
      away.points += rules.points.loss;
      home.results.push({ kickoff: m.kickoff, result: "V" });
      away.results.push({ kickoff: m.kickoff, result: "D" });
    } else if (hg < ag) {
      away.won += 1;
      home.lost += 1;
      away.points += rules.points.win;
      home.points += rules.points.loss;
      home.results.push({ kickoff: m.kickoff, result: "D" });
      away.results.push({ kickoff: m.kickoff, result: "V" });
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += rules.points.draw;
      away.points += rules.points.draw;
      home.results.push({ kickoff: m.kickoff, result: "E" });
      away.results.push({ kickoff: m.kickoff, result: "E" });
    }
  }
}

function criterionValue(t: Totals, c: Tiebreaker): number {
  switch (c) {
    case "goal_difference":
    case "h2h_goal_difference":
      return t.goalsFor - t.goalsAgainst;
    case "goals_for":
    case "h2h_goals_for":
      return t.goalsFor;
    case "wins":
      return t.won;
    case "away_goals_for":
    case "h2h_away_goals_for":
      return t.awayGoalsFor;
    case "fewer_goals_against":
      return -t.goalsAgainst;
    case "h2h_points":
      return t.points;
  }
}

const isH2H = (c: Tiebreaker) => c.startsWith("h2h_");

/** Divide uma lista ordenada em grupos de valor igual. */
function splitByValue<T>(items: T[], value: (item: T) => number): T[][] {
  const sorted = [...items].sort((a, b) => value(b) - value(a));
  const groups: T[][] = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (last && value(last[0] as T) === value(item)) last.push(item);
    else groups.push([item]);
  }
  return groups;
}

interface Context {
  overall: Map<string, Totals>;
  matches: readonly StandingsMatch[];
  rules: StandingsRules;
}

function h2hTotals(ctx: Context, teamIds: string[]): Map<string, Totals> {
  const mini = new Map<string, Totals>();
  for (const id of teamIds) {
    const t = ctx.overall.get(id);
    if (t) mini.set(id, emptyTotals(t.team));
  }
  accumulate(mini, ctx.matches, ctx.rules, new Set(teamIds));
  return mini;
}

/**
 * Ordena um grupo de equipas empatadas em pontos aplicando os critérios a partir de `from`.
 * Os critérios de confronto direto consecutivos formam um bloco que se calcula só com os
 * jogos entre as equipas do grupo.
 */
function resolveTie(ctx: Context, teamIds: string[], from: number): string[][] {
  if (teamIds.length <= 1) return [teamIds];
  const criteria = ctx.rules.tiebreakers;
  if (from >= criteria.length) return [teamIds.sort((a, b) => nameOf(ctx, a).localeCompare(nameOf(ctx, b), "pt"))];

  const first = criteria[from] as Tiebreaker;
  if (isH2H(first)) {
    let end = from;
    while (end < criteria.length && isH2H(criteria[end] as Tiebreaker)) end++;
    const block = criteria.slice(from, end);
    const mini = h2hTotals(ctx, teamIds);
    let groups: string[][] = [teamIds];
    for (const c of block) {
      groups = groups.flatMap((g) => (g.length > 1 ? splitByValue(g, (id) => criterionValue(mini.get(id) as Totals, c)) : [g]));
    }
    return groups.flatMap((g) => {
      if (g.length <= 1) return [g];
      // Se o bloco separou alguma equipa, as que continuam empatadas voltam a ser
      // comparadas só entre si (quando a competição o prevê).
      if (ctx.rules.reapplyHeadToHead && g.length < teamIds.length) return resolveTie(ctx, g, from);
      return resolveTie(ctx, g, end);
    });
  }

  const groups = splitByValue(teamIds, (id) => criterionValue(ctx.overall.get(id) as Totals, first));
  return groups.flatMap((g) => (g.length > 1 ? resolveTie(ctx, g, from + 1) : [g]));
}

function nameOf(ctx: Context, id: string): string {
  return ctx.overall.get(id)?.team.name ?? id;
}

export interface ComputeStandingsInput {
  teams: readonly TeamRef[];
  matches: readonly StandingsMatch[];
  rules: StandingsRules;
  adjustments?: readonly PointsAdjustment[];
  /** Que jogos entram: todos, só em casa ou só fora (para as tabelas casa/fora). */
  venue?: "total" | "home" | "away";
}

/**
 * Classificação a partir dos jogos. Equipas ainda empatadas depois de todos os critérios
 * ficam com a mesma posição (empate verdadeiro) e ordenadas por nome.
 */
export function computeStandings(input: ComputeStandingsInput): StandingRow[] {
  const { teams, rules } = input;
  const venue = input.venue ?? "total";
  const overall = new Map<string, Totals>();
  for (const team of teams) overall.set(team.id, emptyTotals(team));

  const matches = input.matches;

  if (venue === "total") {
    accumulate(overall, matches, rules);
  } else {
    // Tabelas casa/fora: cada equipa só soma os jogos no papel pedido.
    for (const m of matches) {
      const single = new Map<string, Totals>();
      const homeT = overall.get(m.homeId);
      const awayT = overall.get(m.awayId);
      if (!homeT || !awayT) continue;
      const scratchHome = emptyTotals(homeT.team);
      const scratchAway = emptyTotals(awayT.team);
      single.set(m.homeId, scratchHome);
      single.set(m.awayId, scratchAway);
      accumulate(single, [m], rules);
      const target = venue === "home" ? homeT : awayT;
      const scratch = venue === "home" ? scratchHome : scratchAway;
      target.played += scratch.played;
      target.won += scratch.won;
      target.drawn += scratch.drawn;
      target.lost += scratch.lost;
      target.goalsFor += scratch.goalsFor;
      target.goalsAgainst += scratch.goalsAgainst;
      target.awayGoalsFor += scratch.awayGoalsFor;
      target.points += scratch.points;
      target.results.push(...scratch.results);
    }
  }

  if (venue === "total") {
    for (const adj of input.adjustments ?? []) {
      const t = overall.get(adj.teamId);
      if (!t) continue;
      t.points += adj.points;
      t.adjustment += adj.points;
      t.notes.push(adj.reason);
    }
  }

  // Nas tabelas casa/fora não há confronto direto: desempata-se só pelos totais.
  const effectiveRules =
    venue === "total" ? rules : { ...rules, tiebreakers: rules.tiebreakers.filter((c) => !isH2H(c)) };
  const ctx: Context = { overall, matches, rules: effectiveRules };
  const byPoints = splitByValue([...overall.keys()], (id) => (overall.get(id) as Totals).points);
  const ordered = byPoints.flatMap((g) => resolveTie(ctx, g, 0));

  const rows: StandingRow[] = [];
  let position = 1;
  for (const group of ordered) {
    for (const id of group) {
      const t = overall.get(id) as Totals;
      const form = [...t.results]
        .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff))
        .slice(-rules.formLength)
        .map((r) => r.result);
      rows.push({
        position,
        team: t.team,
        played: t.played,
        won: t.won,
        drawn: t.drawn,
        lost: t.lost,
        goalsFor: t.goalsFor,
        goalsAgainst: t.goalsAgainst,
        goalDifference: t.goalsFor - t.goalsAgainst,
        points: t.points,
        form: form.length ? form : null,
        pointsAdjustment: t.adjustment,
        note: t.notes.length ? t.notes.join("; ") : null,
      });
    }
    position += group.length;
  }
  return rows;
}

/**
 * Classificação ao vivo: soma os resultados dos jogos a decorrer à classificação de base.
 * A classificação de base tem de ser anterior a esses jogos. O resultado é provisório.
 * A ordem resolve-se só por pontos, diferença de golos e golos marcados, porque os critérios
 * de confronto direto não estão disponíveis numa tabela já agregada; a interface diz que é provisória.
 */
export function applyLiveResults(
  base: readonly StandingRow[],
  live: readonly { homeId: string; awayId: string; score: Score }[],
  rules: Pick<StandingsRules, "points">,
): StandingRow[] {
  const rows = base.map((r) => ({ ...r }));
  const byId = new Map(rows.map((r) => [r.team.id, r]));
  for (const m of live) {
    const home = byId.get(m.homeId);
    const away = byId.get(m.awayId);
    if (!home || !away) continue;
    home.played += 1;
    away.played += 1;
    home.goalsFor += m.score.home;
    home.goalsAgainst += m.score.away;
    away.goalsFor += m.score.away;
    away.goalsAgainst += m.score.home;
    home.goalDifference = home.goalsFor - home.goalsAgainst;
    away.goalDifference = away.goalsFor - away.goalsAgainst;
    if (m.score.home > m.score.away) {
      home.won += 1;
      away.lost += 1;
      home.points += rules.points.win;
      away.points += rules.points.loss;
    } else if (m.score.home < m.score.away) {
      away.won += 1;
      home.lost += 1;
      away.points += rules.points.win;
      home.points += rules.points.loss;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += rules.points.draw;
      away.points += rules.points.draw;
    }
  }
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.goalDifference - a.goalDifference ||
      b.goalsFor - a.goalsFor ||
      a.position - b.position,
  );
  rows.forEach((r, i) => {
    r.position = i + 1;
  });
  return rows;
}

/**
 * Classificação da forma: pontos nos últimos `rules.formLength` jogos de cada equipa.
 * Ordem por pontos, diferença de golos e golos marcados nesses jogos; quem continua empatado
 * partilha a posição. Não há confronto direto: são poucos jogos e contra adversários diferentes.
 */
export function computeFormStandings(input: Pick<ComputeStandingsInput, "teams" | "matches" | "rules">): StandingRow[] {
  const { teams, matches, rules } = input;
  const sorted = [...matches].sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
  const totals = teams.map((team) => {
    const t = emptyTotals(team);
    const own = sorted.filter((m) => m.homeId === team.id || m.awayId === team.id).slice(0, rules.formLength);
    const scratch = new Map<string, Totals>();
    for (const m of own) {
      const otherId = m.homeId === team.id ? m.awayId : m.homeId;
      scratch.clear();
      scratch.set(team.id, t);
      scratch.set(otherId, emptyTotals({ ...team, id: otherId }));
      accumulate(scratch, [m], rules);
    }
    return t;
  });
  const key = (t: Totals) => [t.points, t.goalsFor - t.goalsAgainst, t.goalsFor] as const;
  totals.sort((a, b) => {
    const [pa, da, ga] = key(a);
    const [pb, db, gb] = key(b);
    return pb - pa || db - da || gb - ga || a.team.shortName.localeCompare(b.team.shortName, "pt");
  });
  let previous: readonly number[] | null = null;
  let position = 0;
  return totals.map((t, i) => {
    const k = key(t);
    if (!previous || k.some((v, j) => v !== previous![j])) position = i + 1;
    previous = k;
    const form = [...t.results].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff)).map((r) => r.result);
    return {
      position,
      team: t.team,
      played: t.played,
      won: t.won,
      drawn: t.drawn,
      lost: t.lost,
      goalsFor: t.goalsFor,
      goalsAgainst: t.goalsAgainst,
      goalDifference: t.goalsFor - t.goalsAgainst,
      points: t.points,
      form: form.length ? form : null,
      pointsAdjustment: 0,
      note: null,
    };
  });
}
