import { describe, expect, it } from "vitest";
import { competitionTeamStats, intervalOf, positionHistory, type TeamMatchInput } from "@/domain/equipa";
import { GENERIC_RULES } from "@/domain/standings";
import type { CompetitionRef, Match, MatchEvent, Side, TeamMatchStats, TeamRef } from "@/domain/types";

const COMP: CompetitionRef = { id: "c", slug: "liga", name: "Liga", shortName: "Liga", area: "Portugal", scope: "portugal", coverage: "A" };
const team = (id: string): TeamRef => ({ id, slug: id, name: id.toUpperCase(), shortName: id.toUpperCase(), tla: null, colors: null });
const A = team("a");
const B = team("b");
const C = team("c");
const PROV = { source: "demo" as const, sourceUpdatedAt: null, fetchedAt: "2026-12-01T00:00:00Z" };

function match(id: string, home: TeamRef, away: TeamRef, score: [number, number] | null, matchday: number, status: Match["status"] = "finished"): Match {
  return {
    id,
    slug: id,
    competition: COMP,
    seasonId: "s",
    seasonLabel: "2026/27",
    stage: null,
    group: null,
    round: `Jornada ${matchday}`,
    matchday,
    kickoff: `2026-09-${String(matchday).padStart(2, "0")}T18:00:00Z`,
    kickoffTimeKnown: true,
    status,
    minute: null,
    addedTime: null,
    home,
    away,
    score: score ? { home: score[0], away: score[1] } : null,
    halfTime: null,
    penalties: null,
    decidedBy: null,
    winner: null,
    aggregate: null,
    leg: null,
    redCards: null,
    venue: null,
    referee: null,
    attendance: null,
    tvChannels: null,
    coverage: "A",
    trust: null,
    note: null,
    provenance: PROV,
    version: 1,
  };
}

function goal(side: Side, minute: number, period: MatchEvent["period"] = minute <= 45 ? "1H" : "2H", type: MatchEvent["type"] = "goal"): MatchEvent {
  return { id: `${side}-${minute}`, type, side, minute, addedTime: null, period, player: null, assist: null, playerOut: null, detail: null, cancelled: false, provenance: PROV };
}

function stats(home: TeamMatchStats["home"], away: TeamMatchStats["away"]): TeamMatchStats {
  return { period: "total", home, away, provenance: PROV };
}

describe("intervalos de 15 minutos", () => {
  it("descontos ficam no fim da parte; prolongamento à parte; penáltis do desempate não contam", () => {
    expect(intervalOf({ minute: 1, period: "1H" })).toBe("1–15");
    expect(intervalOf({ minute: 15, period: "1H" })).toBe("1–15");
    expect(intervalOf({ minute: 16, period: "1H" })).toBe("16–30");
    expect(intervalOf({ minute: 45, period: "1H" })).toBe("31–45+");
    expect(intervalOf({ minute: 46, period: "2H" })).toBe("46–60");
    expect(intervalOf({ minute: 90, period: "2H" })).toBe("76–90+");
    expect(intervalOf({ minute: 105, period: "ET" })).toBe("Prolongamento");
    expect(intervalOf({ minute: null, period: "2H" })).toBeNull();
    expect(intervalOf({ minute: 120, period: "PEN" })).toBeNull();
  });
});

describe("estatísticas de equipa na competição", () => {
  const inputs: TeamMatchInput[] = [
    { match: match("m1", A, B, [2, 0], 1), stats: stats({ shots_total: 15, fouls: 10 }, { shots_total: 6, fouls: 14 }), events: [goal("home", 10), goal("home", 80)] },
    { match: match("m2", C, A, [1, 1], 2), stats: stats({ shots_total: 9, fouls: 12 }, { shots_total: 11, fouls: 10 }), events: [goal("home", 50), goal("away", 46)] },
    { match: match("m3", B, C, [0, 3], 3), stats: null, events: [goal("away", 5)] },
    { match: match("m4", A, C, null, 4, "scheduled"), stats: null, events: null },
  ];
  const all = competitionTeamStats([A, B, C], COMP, "2026/27", inputs);

  it("registo total, em casa e fora a partir dos jogos terminados", () => {
    const a = all.get("a")!;
    expect(a.record.total).toEqual({ played: 2, won: 1, drawn: 1, lost: 0, goalsFor: 3, goalsAgainst: 1, cleanSheets: 1, failedToScore: 0 });
    expect(a.record.home.played).toBe(1);
    expect(a.record.away).toMatchObject({ played: 1, drawn: 1 });
  });

  it("médias por jogo só sobre os jogos em que a fonte deu a estatística", () => {
    const c = all.get("c")!;
    const shots = c.metrics.find((m) => m.id === "shots_total")!;
    expect(shots.value).toBe(9);
    expect(shots.matches).toBe(1);
    expect(c.metrics.find((m) => m.id === "golos")!.matches).toBe(2);
  });

  it("posição em cada métrica: 1.º é o melhor, empates partilham a posição, menos é melhor nos golos sofridos e faltas", () => {
    const rank = (team: string, id: string) => all.get(team)!.metrics.find((m) => m.id === id)!.rank;
    expect(rank("a", "shots_total")).toBe(1); // 13 por jogo
    expect(rank("a", "sofridos")).toBe(1); // 0,5 por jogo
    expect(rank("b", "sofridos")).toBe(3);
    expect(rank("a", "fouls")).toBe(1); // 10 por jogo: o menor
    expect(rank("c", "fouls")).toBe(2);
    expect(all.get("a")!.metrics.find((m) => m.id === "fouls")!.rankOf).toBe(3);
  });

  it("golos por intervalo só com jogos em que os eventos explicam o resultado", () => {
    const a = all.get("a")!;
    expect(a.matchesWithEvents).toBe(2);
    expect(a.goalsByInterval!.find((i) => i.label === "1–15")).toEqual({ label: "1–15", scored: 1, conceded: 0 });
    expect(a.goalsByInterval!.find((i) => i.label === "46–60")).toEqual({ label: "46–60", scored: 1, conceded: 1 });
    // No jogo m3 só há 1 de 3 golos com evento: não entra.
    expect(all.get("b")!.matchesWithEvents).toBe(1);
    expect(all.get("c")!.goalsByInterval!.some((i) => i.label === "Prolongamento")).toBe(false);
  });

  it("autogolo conta para a equipa a quem dá o golo", () => {
    const own = competitionTeamStats([A, B], COMP, null, [{ match: match("x", A, B, [1, 0], 1), stats: null, events: [goal("home", 30, "1H", "own_goal")] }]);
    expect(own.get("a")!.goalsByInterval!.find((i) => i.label === "16–30")!.scored).toBe(1);
    expect(own.get("b")!.goalsByInterval!.find((i) => i.label === "16–30")!.conceded).toBe(1);
  });
});

describe("posição por jornada", () => {
  it("recalcula a classificação no fim de cada jornada", () => {
    const m = (id: string, h: TeamRef, a: TeamRef, s: [number, number], day: number) => ({
      id,
      homeId: h.id,
      awayId: a.id,
      kickoff: `2026-09-${String(day).padStart(2, "0")}T18:00:00Z`,
      score: { home: s[0], away: s[1] },
      awarded: false,
      matchday: day,
    });
    const matches = [m("1", A, B, [0, 1], 1), m("2", B, C, [0, 2], 2), m("3", A, C, [3, 0], 3)];
    expect(positionHistory({ teamId: "a", teams: [A, B, C], matches, rules: GENERIC_RULES })).toEqual([
      // Quem ainda não jogou também conta: C (0 pts, DG 0) fica à frente de A (0 pts, DG −1).
      { matchday: 1, position: 3 },
      { matchday: 2, position: 3 },
      { matchday: 3, position: 1 },
    ]);
    // Antes do primeiro jogo da equipa não há ponto.
    expect(positionHistory({ teamId: "c", teams: [A, B, C], matches, rules: GENERIC_RULES })[0]!.matchday).toBe(2);
  });
});
