import { describe, expect, it } from "vitest";
import { knockoutRounds, type StageInfo } from "@/domain/eliminatorias";
import { assists, cards, cleanSheets, ratingRanking, scorers, teamOfTheRound, type PlayerAppearance, type RankingEvent } from "@/domain/rankings";
import { computeFormStandings, computeStandings, GENERIC_RULES, type StandingsMatch, type StandingsRules } from "@/domain/standings";
import type { SeasonLine } from "@/domain/epoca";
import { summarize } from "@/domain/epoca";
import type { CompetitionRef, Match, PlayerRef, PositionGroup, Provenance, Rating, Score, TeamRef } from "@/domain/types";

const PROV: Provenance = { source: "demo", sourceUpdatedAt: null, fetchedAt: "2026-12-01T00:00:00Z" };
const COMP: CompetitionRef = { id: "c", slug: "taca", name: "Taça", shortName: "Taça", area: "PT", scope: "portugal", coverage: "B" };
const team = (id: string): TeamRef => ({ id, slug: id, name: id.toUpperCase(), shortName: id.toUpperCase(), tla: null, colors: null });
const [A, B, C, D, E, F, G, H] = ["a", "b", "c", "d", "e", "f", "g", "h"].map(team) as [TeamRef, TeamRef, TeamRef, TeamRef, TeamRef, TeamRef, TeamRef, TeamRef];

let seq = 0;
function ko(round: string, home: TeamRef, away: TeamRef, score: [number, number] | null, opts: Partial<Match> = {}): Match {
  seq += 1;
  return {
    id: `m${seq}`, slug: `m${seq}`, competition: COMP, seasonId: "s", seasonLabel: "2026/27", stage: null, group: null,
    round, matchday: null, kickoff: opts.kickoff ?? `2026-10-${String(seq).padStart(2, "0")}T20:00:00Z`, kickoffTimeKnown: true,
    status: score ? "finished" : "scheduled", minute: null, addedTime: null, home, away,
    score: score ? { home: score[0], away: score[1] } : null, halfTime: null, penalties: null, decidedBy: score ? "regular" : null,
    winner: null, aggregate: null, leg: null, redCards: null, venue: null, referee: null, attendance: null, tvChannels: null,
    coverage: "B", trust: null, note: null, provenance: PROV, version: 1, ...opts,
  };
}

describe("eliminatórias em árvore", () => {
  it("duas mãos: agregado do ponto de vista da equipa da casa na 1.ª mão; prolongamento conta, penáltis não", () => {
    const rounds = knockoutRounds([
      ko("Meias-finais", A, B, [2, 1], { leg: 1 }),
      ko("Meias-finais", B, A, [1, 0], { leg: 2, decidedBy: "penalties", penalties: { home: 4, away: 3 } }),
    ]);
    const [tie] = rounds[0]!.ties;
    expect(tie!.teams.map((t) => t.id)).toEqual(["a", "b"]);
    expect(tie!.aggregate).toEqual({ home: 2, away: 2 });
    // Penáltis na 2.ª mão (B em casa 4–3): do ponto de vista de A ficam 3–4.
    expect(tie!.penalties).toEqual({ home: 3, away: 4 });
    expect(tie!).toMatchObject({ state: "terminada", decidedBy: "penaltis", winner: { id: "b" } });
  });

  it("agregado empatado sem penáltis: nenhuma regra de golos fora; decide quem aparece na ronda seguinte", () => {
    const rounds = knockoutRounds([
      ko("Meias-finais", A, B, [1, 1], { leg: 1 }),
      ko("Meias-finais", B, A, [2, 2], { leg: 2 }),
      ko("Final", A, C, null),
    ]);
    expect(rounds.map((r) => r.name)).toEqual(["Meias-finais", "Final"]);
    expect(rounds[0]!.ties[0]).toMatchObject({ aggregate: { home: 3, away: 3 }, winner: { id: "a" }, decidedBy: "ronda_seguinte" });
    // Sem ronda seguinte nos dados, fica por decidir em vez de se inventar a regra.
    const alone = knockoutRounds([ko("Meias-finais", A, B, [1, 1], { leg: 1 }), ko("Meias-finais", B, A, [2, 2], { leg: 2 })]);
    expect(alone[0]!.ties[0]).toMatchObject({ winner: null, decidedBy: null, state: "terminada" });
  });

  it("1.ª mão jogada e 2.ª por marcar: a decorrer; secretaria decide; jogo único no prolongamento", () => {
    const [half] = knockoutRounds([ko("Oitavos", A, B, [3, 0], { leg: 1 })])[0]!.ties;
    expect(half).toMatchObject({ state: "a_decorrer", winner: null, aggregate: { home: 3, away: 0 } });
    const [awarded] = knockoutRounds([ko("Oitavos", C, D, [0, 3], { status: "awarded", winner: "away", decidedBy: "awarded" })])[0]!.ties;
    expect(awarded).toMatchObject({ winner: { id: "d" }, decidedBy: "secretaria" });
    const [et] = knockoutRounds([ko("Final", E, F, [2, 1], { decidedBy: "extra_time" })])[0]!.ties;
    expect(et).toMatchObject({ winner: { id: "e" }, decidedBy: "prolongamento" });
  });

  it("árvore: os quartos ficam pela ordem das meias que alimentam; fases com tipo mandam", () => {
    const matches = [
      ko("Quartos de final", A, B, [1, 0]),
      ko("Quartos de final", C, D, [0, 1]),
      ko("Quartos de final", E, F, [2, 0]),
      ko("Quartos de final", G, H, [0, 2]),
      // Meias: E–H primeiro, depois A–D.
      ko("Meias-finais", E, H, null),
      ko("Meias-finais", A, D, null),
    ];
    const rounds = knockoutRounds(matches);
    expect(rounds[1]!.ties.map((t) => t.teams.map((x) => x.id).join("-"))).toEqual(["e-h", "a-d"]);
    expect(rounds[0]!.ties.map((t) => t.teams.map((x) => x.id).join("-"))).toEqual(["e-f", "g-h", "a-b", "c-d"]);

    // Com fases conhecidas, os jogos da fase de liga não entram, mesmo sem jornada.
    const stages: StageInfo[] = [
      { name: "Fase de liga", kind: "league", order: 1 },
      { name: "Play-off", kind: "playoff", order: 2 },
    ];
    const withStages = knockoutRounds([ko("Fase de liga", A, B, [1, 1], { stage: "Fase de liga" }), ko("Play-off", C, D, [1, 0], { stage: "Play-off" })], stages);
    expect(withStages.map((r) => r.name)).toEqual(["Play-off"]);
  });
});

const sm = (id: string, h: TeamRef, a: TeamRef, s: [number, number], day: number): StandingsMatch => ({
  id, homeId: h.id, awayId: a.id, kickoff: `2026-09-${String(day).padStart(2, "0")}T18:00:00Z`, score: { home: s[0], away: s[1] },
});

describe("vistas da classificação", () => {
  const matches = [sm("1", A, B, [1, 0], 1), sm("2", B, C, [2, 2], 2), sm("3", C, A, [3, 0], 3), sm("4", A, C, [0, 1], 4), sm("5", B, A, [0, 2], 5), sm("6", C, B, [1, 1], 6)];

  it("forma: pontos nos últimos N jogos de cada equipa, empate verdadeiro partilha a posição", () => {
    const rules: StandingsRules = { ...GENERIC_RULES, formLength: 2 };
    const rows = computeFormStandings({ teams: [A, B, C], matches, rules });
    // Últimos 2: A (D 0-1, V 2-0) = 3; B (D 0-2, E 1-1) = 1; C (V 1-0, E 1-1) = 4.
    expect(rows.map((r) => [r.position, r.team.id, r.points, r.played, r.form?.join("")])).toEqual([
      [1, "c", 4, 2, "VE"],
      [2, "a", 3, 2, "DV"],
      [3, "b", 1, 2, "DE"],
    ]);
  });

  it("casa e fora: cada equipa só soma os jogos nesse papel, sem confronto direto", () => {
    const home = computeStandings({ teams: [A, B, C], matches, rules: GENERIC_RULES, venue: "home" });
    expect(home.find((r) => r.team.id === "a")).toMatchObject({ played: 2, won: 1, lost: 1, points: 3 });
    const away = computeStandings({ teams: [A, B, C], matches, rules: GENERIC_RULES, venue: "away" });
    expect(away.find((r) => r.team.id === "a")).toMatchObject({ played: 2, won: 1, lost: 1, goalsFor: 2, goalsAgainst: 3 });
  });

  it("segunda fase com pontos transportados e critérios próprios da competição (sem confronto direto)", () => {
    const rules: StandingsRules = { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["goal_difference", "goals_for"], reapplyHeadToHead: false, formLength: 5 };
    const rows = computeStandings({
      teams: [A, B],
      matches: [sm("x", A, B, [0, 1], 1)],
      rules,
      adjustments: [{ teamId: "a", points: 8, reason: "Metade dos pontos da 1.ª fase" }, { teamId: "b", points: 4, reason: "Metade dos pontos da 1.ª fase" }],
    });
    expect(rows.map((r) => [r.team.id, r.points, r.pointsAdjustment])).toEqual([["a", 8, 8], ["b", 7, 4]]);
  });
});

const P = (id: string): PlayerRef => ({ id, slug: id, name: `Jogador ${id.toUpperCase()}`, shortName: id });
const ev = (type: RankingEvent["type"], side: RankingEvent["side"], player: PlayerRef | null, opts: Partial<RankingEvent> = {}): RankingEvent => ({
  type, side, player, assist: null, cancelled: false, home: A, away: B, kickoff: "2026-10-01T20:00:00Z", ...opts,
});

describe("rankings da competição", () => {
  it("marcadores: golos de penálti contam e aparecem à parte; anulados e autogolos não; empatados partilham", () => {
    const rows = scorers([
      ev("goal", "home", P("x"), { assist: P("y") }),
      ev("penalty_goal", "home", P("x")),
      ev("goal", "away", P("z")),
      ev("goal", "away", P("z"), { cancelled: true }),
      ev("own_goal", "home", P("w")),
      ev("goal", "home", P("y")),
    ]);
    expect(rows.map((r) => [r.position, r.item.id, r.value, r.secondary, r.team.id])).toEqual([
      [1, "x", 2, 1, "a"],
      [2, "y", 1, 0, "a"],
      [2, "z", 1, 0, "b"],
    ]);
    expect(assists([ev("goal", "home", P("x"), { assist: P("y") })])[0]).toMatchObject({ item: { id: "y" }, value: 1 });
  });

  it("jogador transferido a meio da época: aparece com a equipa do último evento", () => {
    const rows = scorers([ev("goal", "home", P("x"), { kickoff: "2026-09-01T20:00:00Z" }), ev("goal", "home", P("x"), { home: C, kickoff: "2026-11-01T20:00:00Z" })]);
    expect(rows[0]).toMatchObject({ value: 2, team: { id: "c" } });
  });

  it("cartões: amarelos e vermelhos (segundo amarelo conta como vermelho), corte sem separar empatados", () => {
    const rows = cards([ev("yellow_card", "home", P("x")), ev("second_yellow", "home", P("x")), ev("yellow_card", "away", P("z")), ev("red_card", "away", P("q"))], 2);
    expect(rows.map((r) => [r.position, r.item.id, r.value, r.secondary])).toEqual([
      [1, "x", 1, 1],
      [2, "z", 1, 0],
    ]);
    expect(cards([ev("yellow_card", "home", P("x")), ev("yellow_card", "home", P("y")), ev("yellow_card", "home", P("z"))], 2)).toHaveLength(3);
  });

  it("jogos sem sofrer por equipa, com os jogos ao lado", () => {
    const rows = cleanSheets([
      { home: A, away: B, score: { home: 1, away: 0 } },
      { home: B, away: A, score: { home: 0, away: 0 } },
    ]);
    expect(rows.map((r) => [r.item.id, r.value, r.secondary])).toEqual([["a", 2, 2], ["b", 1, 2]]);
  });
});

function line(id: string, ratings: { kind: Rating["kind"]; formulaVersion: string | null; value: number; count: number }[]): SeasonLine {
  const summary = { ...summarize([]), ratings: ratings.map((r) => ({ ...r, source: "demo" as const })) };
  return { player: P(id), team: A, competition: COMP, seasonId: "s", seasonLabel: "2026/27", position: "M", summary };
}

describe("ratings e onze da jornada", () => {
  it("rating médio: só um tipo (o da fonte primeiro) e mínimo de jogos", () => {
    const r = ratingRanking([
      line("x", [{ kind: "fornecedor", formulaVersion: null, value: 7.4, count: 10 }]),
      line("y", [{ kind: "fornecedor", formulaVersion: null, value: 7.9, count: 3 }]),
      line("z", [{ kind: "proprio", formulaVersion: "1", value: 8.4, count: 10 }]),
    ])!;
    expect(r).toMatchObject({ kind: "fornecedor", minGames: 4 });
    expect(r.rows.map((x) => x.item.id)).toEqual(["x"]);
    expect(ratingRanking([line("z", [{ kind: "proprio", formulaVersion: "1", value: 7, count: 5 }])])).toMatchObject({ kind: "proprio", formulaVersion: "1" });
    expect(ratingRanking([])).toBeNull();
  });

  const app = (id: string, position: PositionGroup, value: number, minutes = 90, rating: Partial<Rating> = {}): PlayerAppearance => ({
    player: { id: `p-${id}`, slug: `p-${id}`, name: `Jogador ${id}`, shortName: null },
    match: { id: `m-${id}`, slug: `m-${id}`, kickoff: null, competition: COMP, seasonId: "s", seasonLabel: null, round: "Jornada 1", matchday: 1 },
    team: A, opponent: B, side: "home", score: null as Score | null, started: true, position,
    rating: { value, kind: "fornecedor", source: "demo", formulaVersion: null, ...rating } as Rating, stats: { minutes },
  });

  it("onze da jornada: 4-3-3 pelos melhores ratings, com minutos mínimos e sem misturar tipos", () => {
    const pool = [app("g1", "G", 7), app("g2", "G", 7.5), ...["d1", "d2", "d3", "d4", "d5"].map((id, i) => app(id, "D", 6 + i / 10)), ...["m1", "m2", "m3"].map((id) => app(id, "M", 7)), ...["a1", "a2", "a3"].map((id) => app(id, "A", 7)), app("a4", "A", 9.5, 20)];
    const onze = teamOfTheRound(pool);
    expect(onze.status).toBe("ok");
    if (onze.status !== "ok") return;
    expect(onze.players).toHaveLength(11);
    expect(onze.players.find((p) => p.position === "G")!.appearance.match.id).toBe("m-g2");
    expect(onze.players.filter((p) => p.position === "D").map((p) => p.appearance.match.id)).not.toContain("m-d1");
    // 20 minutos não chegam, mesmo com 9,5.
    expect(onze.players.map((p) => p.appearance.match.id)).not.toContain("m-a4");
    expect(teamOfTheRound([...pool, app("x", "M", 8, 90, { kind: "proprio", formulaVersion: "1" })])).toEqual({ status: "indisponivel", reason: "tipos" });
    expect(teamOfTheRound(pool.filter((p) => p.position !== "G"))).toEqual({ status: "indisponivel", reason: "jogadores" });
  });
});
