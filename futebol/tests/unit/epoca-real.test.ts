import { describe, expect, it } from "vitest";
import { seasonIndex, seasonPositionHistory, seasonTeamStats } from "@/data/epoca-real";
import { seasonDataSchema, type SeasonData } from "@/data/esquemas";

const team = (id: string) => ({ id, slug: id, name: id.toUpperCase(), shortName: id.toUpperCase(), tla: null, colors: null });

/** Três equipas, duas jornadas; estatísticas de jogadores só no primeiro jogo, sem rating da fonte. */
function data(overrides: Partial<SeasonData> = {}): SeasonData {
  return seasonDataSchema.parse({
    competition: { id: "c1", slug: "liga", name: "Liga", shortName: "Liga", area: "PT", scope: "portugal", coverage: "B" },
    type: "league",
    seasonId: "s1",
    seasonLabel: "2026/27",
    rules: null,
    teams: [team("a"), team("b"), team("c")],
    matches: [
      { id: "m1", slug: "a-b", kickoff: "2026-09-01T18:00:00.000Z", status: "finished", home: "a", away: "b", score: { home: 2, away: 0 }, matchday: 1, events: true },
      { id: "m2", slug: "c-a", kickoff: "2026-09-08T18:00:00.000Z", status: "finished", home: "c", away: "a", score: { home: 3, away: 0 }, matchday: 2, events: false },
      { id: "m3", slug: "b-c", kickoff: "2026-09-08T18:00:00.000Z", status: "finished", home: "b", away: "c", score: { home: 1, away: 1 }, matchday: 2, events: false },
    ],
    teamStats: [{ m: 0, side: "home", stats: { possession: 60 } }],
    goals: [
      { m: 0, type: "goal", side: "home", minute: 10, period: "1H" },
      { m: 0, type: "penalty_goal", side: "home", minute: 80, period: "2H" },
    ],
    players: [
      { id: "p1", slug: "p1", name: "Avançado Um", position: "A" },
      { id: "nome-x", name: "Só Nome" },
    ],
    keys: ["assists", "duels_won", "goals", "passes_accurate", "passes_total", "tackles", "xg_inventado"],
    rows: [
      { m: 0, side: "home", p: 0, pos: "A", st: true, min: 90, src: "highlightly", x: [0, 4, 2, 15, 20, 1, 0.7] },
      { m: 0, side: "away", p: 1, min: 90, src: "highlightly", x: [0, 2, 0, 30, 35, 2, null] },
    ],
    adjustments: [],
    updatedAt: "2026-09-08T20:00:00.000Z",
    ...overrides,
  })!;
}

describe("modo real: época montada a partir dos ingredientes da base de dados", () => {
  it("sem rating da fonte, calcula o nosso; titular só quando há onze desse lado; chaves desconhecidas ignoradas", () => {
    const ix = seasonIndex(data());
    const [a] = ix.appearances.get("p1")!.appearances;
    expect(a).toMatchObject({ side: "home", started: true, position: "A", team: { id: "a" }, opponent: { id: "b" } });
    expect(a!.rating).toMatchObject({ kind: "proprio", formulaVersion: "1", source: "highlightly" });
    expect(a!.stats).toMatchObject({ minutes: 90, goals: 2 });
    expect(a!.stats).not.toHaveProperty("xg_inventado");
    // Sem onze do lado de fora: titular desconhecido (null), nunca «suplente» inventado.
    expect(ix.appearances.get("nome-x")!.appearances[0]!.started).toBeNull();
  });

  it("estatísticas de equipa: golos por intervalo só de jogos com eventos; posição em cada métrica", () => {
    const stats = seasonTeamStats(data());
    const a = stats.get("a")!;
    expect(a.record.total).toMatchObject({ played: 2, won: 1, lost: 1, goalsFor: 2, goalsAgainst: 3 });
    expect(a.matchesWithEvents).toBe(1);
    expect(a.metrics.find((m) => m.id === "possession")).toMatchObject({ value: 60, matches: 1, rank: 1, rankOf: 1 });
  });

  it("posição por jornada: com critérios gerais quando a época não tem regras guardadas, e diz isso", () => {
    const history = seasonPositionHistory(data(), "a")!;
    expect(history.points).toEqual([
      { matchday: 1, position: 1 },
      { matchday: 2, position: 2 },
    ]);
    expect(history.genericRules).toBe(true);
    const withRules = seasonPositionHistory(data({ rules: { points: { win: 3, draw: 1, loss: 0 }, tiebreakers: ["goal_difference"], reapplyHeadToHead: false, formLength: 5 } }), "a")!;
    expect(withRules.genericRules).toBe(false);
    expect(seasonPositionHistory(data({ type: "cup" }), "a")).toBeNull();
  });

  it("distritais (nível D): só contam resultados confirmados", () => {
    const d = data({
      competition: { id: "c9", slug: "honra", name: "Honra", shortName: "Honra", area: "AF", scope: "distrital", coverage: "D" },
    });
    d.matches[0]!.trust = "nao_confirmado";
    d.matches[1]!.trust = "oficial";
    d.matches[2]!.trust = "confirmado_clube";
    expect(seasonTeamStats(d).get("a")!.record.total.played).toBe(1);
  });
});
