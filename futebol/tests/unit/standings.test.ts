import { describe, expect, it } from "vitest";
import { applyLiveResults, computeStandings, GENERIC_RULES, type StandingsMatch, type StandingsRules } from "@/domain/standings";
import type { TeamRef } from "@/domain/types";

const team = (id: string, name = id): TeamRef => ({ id, name, shortName: name, slug: id }) as TeamRef;
let seq = 0;
const m = (homeId: string, awayId: string, h: number, a: number, day = 1): StandingsMatch => ({
  id: `m${++seq}`,
  homeId,
  awayId,
  kickoff: `2026-09-${String(day).padStart(2, "0")}T15:00:00Z`,
  score: { home: h, away: a },
});

const GD_FIRST: StandingsRules = { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["goal_difference", "goals_for"], reapplyHeadToHead: false, formLength: 5 };

describe("classificação calculada", () => {
  it("conta pontos, golos e forma por ordem cronológica", () => {
    const rows = computeStandings({
      teams: [team("a"), team("b"), team("c")],
      matches: [m("a", "b", 2, 0, 1), m("b", "c", 1, 1, 2), m("c", "a", 0, 1, 3)],
      rules: GD_FIRST,
    });
    // b e c com 1 ponto: c tem melhor diferença de golos (−1 contra −2).
    expect(rows.map((r) => r.team.id)).toEqual(["a", "c", "b"]);
    expect(rows[0]).toMatchObject({ played: 2, won: 2, points: 6, goalsFor: 3, goalsAgainst: 0, goalDifference: 3, position: 1 });
    expect(rows[2]!.form).toEqual(["D", "E"]);
  });

  it("três equipas empatadas: o confronto direto desempata pela diferença de golos entre elas", () => {
    const matches = [m("b", "a", 1, 0), m("a", "c", 5, 0), m("c", "b", 1, 0)];
    const rows = computeStandings({ teams: [team("a"), team("b"), team("c")], matches, rules: GENERIC_RULES });
    expect(rows.map((r) => r.team.id)).toEqual(["a", "b", "c"]);
  });

  it("confronto direto decide entre duas equipas empatadas em pontos", () => {
    const teams = [team("a"), team("b"), team("c"), team("d")];
    // a e b com 4 pontos; b ganhou a a, mas a tem melhor diferença de golos geral.
    const matches = [m("b", "a", 1, 0), m("a", "c", 6, 0), m("a", "d", 0, 0), m("b", "c", 0, 0), m("c", "d", 0, 0)];
    const withH2h = computeStandings({ teams, matches, rules: GENERIC_RULES });
    expect(withH2h.slice(0, 2).map((r) => r.team.id)).toEqual(["b", "a"]);
    const withoutH2h = computeStandings({ teams, matches, rules: GD_FIRST });
    expect(withoutH2h.slice(0, 2).map((r) => r.team.id)).toEqual(["a", "b"]);
  });

  it("reaplica o confronto direto ao subconjunto que continua empatado", () => {
    const teams = [team("p"), team("q"), team("r"), team("s")];
    const matches = [m("p", "q", 1, 0), m("q", "r", 1, 0), m("r", "p", 2, 1), m("p", "s", 1, 0), m("q", "s", 1, 0), m("r", "s", 1, 0)];
    // p, q e r com 6 pontos. Entre os três: todos com 3 pontos e diferença 0; golos: p 2, r 2, q 1.
    // q fica em 3.º; p e r voltam a comparar-se só entre si: r ganhou 2–1.
    const reapply = computeStandings({ teams, matches, rules: GENERIC_RULES });
    expect(reapply.map((r) => r.team.id)).toEqual(["r", "p", "q", "s"]);
    // Sem reaplicação, p e r ficam empatados em tudo e partilham o 1.º lugar.
    const noReapply = computeStandings({ teams, matches, rules: { ...GENERIC_RULES, reapplyHeadToHead: false } });
    expect(noReapply.map((r) => [r.team.id, r.position])).toEqual([
      ["p", 1],
      ["r", 1],
      ["q", 3],
      ["s", 4],
    ]);
  });

  it("dedução de pontos e pontos transportados de uma fase anterior", () => {
    const teams = [team("a"), team("b")];
    const matches = [m("a", "b", 1, 0)];
    const rows = computeStandings({
      teams,
      matches,
      rules: GD_FIRST,
      adjustments: [
        { teamId: "a", points: -6, reason: "Dedução de 6 pontos (decisão disciplinar)" },
        { teamId: "b", points: 4, reason: "Pontos transportados da 1.ª fase" },
      ],
    });
    expect(rows.map((r) => [r.team.id, r.points])).toEqual([
      ["b", 4],
      ["a", -3],
    ]);
    expect(rows[1]!.pointsAdjustment).toBe(-6);
    expect(rows[1]!.note).toContain("Dedução");
  });

  it("derrota na secretaria conta como o resultado atribuído", () => {
    const rows = computeStandings({
      teams: [team("a"), team("b")],
      matches: [{ ...m("a", "b", 0, 3), awarded: true }],
      rules: GD_FIRST,
    });
    expect(rows[0]).toMatchObject({ team: { id: "b" }, points: 3, goalsFor: 3 });
  });

  it("tabelas casa e fora só contam os jogos nesse papel", () => {
    const teams = [team("a"), team("b")];
    const matches = [m("a", "b", 2, 0, 1), m("b", "a", 1, 1, 8)];
    const home = computeStandings({ teams, matches, rules: GENERIC_RULES, venue: "home" });
    const away = computeStandings({ teams, matches, rules: GENERIC_RULES, venue: "away" });
    expect(home.find((r) => r.team.id === "a")).toMatchObject({ played: 1, points: 3 });
    expect(away.find((r) => r.team.id === "a")).toMatchObject({ played: 1, points: 1 });
  });

  it("empate total partilha a posição", () => {
    const rows = computeStandings({ teams: [team("b", "Beta"), team("a", "Alfa")], matches: [], rules: GENERIC_RULES });
    expect(rows.map((r) => r.position)).toEqual([1, 1]);
    expect(rows.map((r) => r.team.name)).toEqual(["Alfa", "Beta"]);
  });

  it("classificação ao vivo é provisória e soma os jogos a decorrer", () => {
    const base = computeStandings({ teams: [team("a"), team("b"), team("c")], matches: [m("a", "c", 1, 0)], rules: GD_FIRST });
    const live = applyLiveResults(base, [{ homeId: "b", awayId: "a", score: { home: 2, away: 0 } }], GD_FIRST);
    expect(live.map((r) => [r.team.id, r.points, r.position])).toEqual([
      ["b", 3, 1],
      ["a", 3, 2],
      ["c", 0, 3],
    ]);
  });
});
