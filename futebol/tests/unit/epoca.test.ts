import { describe, expect, it } from "vitest";
import { characteristics, midrankPercentile, CHARACTERISTICS_MIN_GROUP } from "@/domain/caracteristicas";
import { averageRatings, mainRating, percentage, ratingTrend, savePercentage, seasonLines, statValue, summarize, type Appearance, type SeasonLine } from "@/domain/epoca";
import type { CompetitionRef, PlayerRef, PlayerStatKey, PositionGroup, Rating, TeamRef } from "@/domain/types";

type Stats = Partial<Record<PlayerStatKey, number | null>>;

const COMP: CompetitionRef = { id: "c1", slug: "liga", name: "Liga", shortName: "Liga", area: "Portugal", scope: "portugal", coverage: "A" };
const OTHER: CompetitionRef = { ...COMP, id: "c2", slug: "taca", name: "Taça", shortName: "Taça", coverage: "B" };
const TEAM: TeamRef = { id: "t1", slug: "t1", name: "Equipa", shortName: "Equipa", tla: null, colors: null };
const RIVAL: TeamRef = { ...TEAM, id: "t2", slug: "t2", name: "Rival", shortName: "Rival" };
const PLAYER: PlayerRef = { id: "p1", slug: "p1", name: "Jogador", shortName: "Jogador" };

function rating(value: number, kind: Rating["kind"] = "fornecedor"): Rating {
  return kind === "fornecedor" ? { value, kind, source: "highlightly", formulaVersion: null } : { value, kind, source: "highlightly", formulaVersion: "1" };
}

function app(i: number, stats: Stats, extra: Partial<Appearance> = {}): Appearance {
  return {
    match: { id: `m${i}`, slug: `m${i}`, kickoff: `2026-09-${String(i).padStart(2, "0")}T18:00:00Z`, competition: COMP, seasonId: "s1", seasonLabel: "2026/27", round: null, matchday: i },
    team: TEAM,
    opponent: RIVAL,
    side: "home",
    score: { home: 1, away: 0 },
    started: true,
    position: "A",
    rating: null,
    stats,
    ...extra,
  };
}

describe("agregação da época", () => {
  it("soma os jogos; total desconhecido se faltar num jogo (nunca um número por baixo)", () => {
    const s = summarize([app(1, { minutes: 90, goals: 1, shots_total: 3 }), app(2, { minutes: 45, goals: 0 })]);
    expect(s.appearances).toBe(2);
    expect(s.minutes).toBe(135);
    expect(s.totals.goals).toBe(1);
    expect(s.totals.shots_total).toBeNull();
    expect(s.starts).toBe(2);
    expect(s.lastMatchAt).toBe("2026-09-02T18:00:00Z");
  });

  it("total, por jogo e por 90 (este só a partir de 90 minutos)", () => {
    const s = summarize([app(1, { minutes: 90, goals: 1 }), app(2, { minutes: 90, goals: 2 }), app(3, { minutes: 45, goals: 0 })]);
    expect(statValue(s, "goals", "total")).toBe(3);
    expect(statValue(s, "goals", "jogo")).toBe(1);
    expect(statValue(s, "goals", "90")).toBeCloseTo(1.2, 5);
    expect(statValue(s, "minutes", "90")).toBeNull();
    const short = summarize([app(1, { minutes: 80, goals: 1 })]);
    expect(statValue(short, "goals", "90")).toBeNull();
  });

  it("percentagens só com denominador; defesas sobre remates à baliza enfrentados", () => {
    const s = summarize([app(1, { minutes: 90, passes_total: 40, passes_accurate: 30, saves: 3, goals_conceded: 1 })]);
    expect(percentage(s, "passes_accurate", "passes_total")).toBe(75);
    expect(savePercentage(s)).toBe(75);
    expect(percentage(summarize([app(1, { minutes: 90, goals: 0, shots_total: 0 })]), "goals", "shots_total")).toBeNull();
  });

  it("jogos sem sofrer: 60 minutos ou mais e golos sofridos conhecidos", () => {
    const s = summarize([app(1, { minutes: 90, goals_conceded: 0 }), app(2, { minutes: 30, goals_conceded: 0 }), app(3, { minutes: 90, goals_conceded: 2 })]);
    expect(s.cleanSheets).toBe(1);
    expect(summarize([app(1, { minutes: 90 })]).cleanSheets).toBeNull();
  });

  it("médias de rating separadas por tipo: nunca se misturam", () => {
    const avgs = averageRatings([rating(7), rating(8), rating(6, "proprio")]);
    expect(avgs).toEqual([
      { kind: "fornecedor", source: "highlightly", formulaVersion: null, value: 7.5, count: 2 },
      { kind: "proprio", source: "highlightly", formulaVersion: "1", value: 6, count: 1 },
    ]);
    // Versões diferentes da nossa fórmula também não se misturam.
    expect(averageRatings([rating(6, "proprio"), { ...rating(7, "proprio"), formulaVersion: "2" }])).toHaveLength(2);
  });

  it("o rating principal é o tipo com mais jogos; a evolução usa só esse tipo", () => {
    const apps = [1, 2, 3].map((i) => app(i, { minutes: 90 }, { rating: rating(6 + i) }));
    apps.push(app(4, { minutes: 90 }, { rating: rating(5, "proprio") }));
    const s = summarize(apps);
    expect(mainRating(s)?.kind).toBe("fornecedor");
    expect(ratingTrend(apps, mainRating(s)).map((t) => t.value)).toEqual([7, 8, 9]);
    expect(ratingTrend(apps, mainRating(s), 2).map((t) => t.value)).toEqual([8, 9]);
  });

  it("uma linha por competição e época, mais recente primeiro, com a posição mais frequente", () => {
    const lines = seasonLines(PLAYER, [
      app(1, { minutes: 90 }, { position: "M" }),
      app(2, { minutes: 90 }, { position: "A" }),
      app(3, { minutes: 90 }, { position: "A" }),
      app(9, { minutes: 90 }, { match: { ...app(9, {}).match, competition: OTHER } }),
    ]);
    expect(lines.map((l) => l.competition.slug)).toEqual(["taca", "liga"]);
    expect(lines[1]!.position).toBe("A");
    expect(lines[1]!.summary.appearances).toBe(3);
  });
});

function line(id: string, position: PositionGroup, minutes: number, stats: Stats): SeasonLine {
  return {
    player: { ...PLAYER, id, slug: id, name: id },
    team: TEAM,
    competition: COMP,
    seasonId: "s1",
    seasonLabel: "2026/27",
    position,
    summary: summarize([app(1, { minutes, ...stats })]),
  };
}

/** n avançados com valores crescentes em todas as métricas. */
function forwards(n: number, minutes = 900): SeasonLine[] {
  return Array.from({ length: n }, (_, i) =>
    line(`a${i}`, "A", minutes, {
      goals: i,
      shots_total: 20 + i,
      shots_on_target: 5 + i,
      assists: i,
      key_passes: i * 2,
      passes_total: 300,
      passes_accurate: 200 + i,
      dribbles_attempted: 40,
      dribbles_success: 10 + i,
      tackles: i,
      interceptions: i,
      blocks: i,
      duels_total: 100,
      duels_won: 40 + i,
    }),
  );
}

describe("características e percentis (secção 6.2)", () => {
  it("percentil por posição média: extremos e empates", () => {
    expect(midrankPercentile(1, [1, 2, 3, 4])).toBe(13);
    expect(midrankPercentile(4, [1, 2, 3, 4])).toBe(88);
    expect(midrankPercentile(2, [2, 2, 2, 2])).toBe(50);
    expect(midrankPercentile(1, [1, 2, 3, 4], true)).toBe(88);
  });

  it("seis eixos para jogadores de campo, com percentis 0–100 coerentes", () => {
    const group = forwards(25);
    const best = characteristics(group[24]!, group);
    expect(best.status).toBe("ok");
    if (best.status !== "ok") return;
    expect(best.axes.map((a) => a.label)).toEqual(["Finalização", "Criação", "Passe", "Drible", "Defesa", "Duelos"]);
    expect(best.axes.every((a) => a.percentile! >= 80 && a.percentile! <= 100)).toBe(true);
    expect(best.groupSize).toBe(25);
    expect(best.asOf).toBe("2026-09-01T18:00:00Z");
    const worst = characteristics(group[0]!, group);
    expect(worst.status === "ok" && worst.axes.every((a) => a.percentile! <= 20)).toBe(true);
  });

  it("pontos fortes e fracos mostram o número que os justifica", () => {
    const group = forwards(25);
    const best = characteristics(group[24]!, group);
    if (best.status !== "ok") throw new Error("esperava características");
    expect(best.strengths.length).toBeGreaterThan(0);
    expect(best.strengths.length).toBeLessThanOrEqual(3);
    expect(best.strengths[0]!.text).toMatch(/por 90 min|%/);
    expect(best.strengths[0]!.text).toContain("entre 25 avançados");
    expect(best.weaknesses).toEqual([]);
  });

  it("menos de 450 minutos: explica em vez de desenhar", () => {
    const group = forwards(25);
    const rookie = line("novo", "A", 300, { goals: 3 });
    const r = characteristics(rookie, [...group, rookie]);
    expect(r).toMatchObject({ status: "indisponivel", reason: "minutos" });
    expect(r.status === "indisponivel" && r.message).toContain("Tem 300");
  });

  it(`menos de ${CHARACTERISTICS_MIN_GROUP} jogadores no grupo: explica porquê`, () => {
    const group = forwards(CHARACTERISTICS_MIN_GROUP - 1);
    const r = characteristics(group[0]!, group);
    expect(r).toMatchObject({ status: "indisponivel", reason: "grupo", groupSize: CHARACTERISTICS_MIN_GROUP - 1 });
    expect(r.status === "indisponivel" && r.message).toContain("avançados");
  });

  it("só compara com a mesma posição", () => {
    const group = [...forwards(25), ...Array.from({ length: 5 }, (_, i) => line(`m${i}`, "M", 900, { goals: 50 }))];
    const r = characteristics(group[24]!, group);
    expect(r.groupSize).toBe(25);
  });

  it("sem estatísticas suficientes na competição: indisponível por dados", () => {
    const group = Array.from({ length: 25 }, (_, i) => line(`x${i}`, "A", 900, { goals: i }));
    expect(characteristics(group[0]!, group)).toMatchObject({ status: "indisponivel", reason: "dados" });
  });

  it("guarda-redes têm eixos próprios; golos sofridos: menos é melhor", () => {
    const keepers = Array.from({ length: 22 }, (_, i) =>
      line(`g${i}`, "G", 900, { saves: 20 + i, goals_conceded: 30 - i, passes_total: 300, passes_accurate: 200 + i }),
    );
    const r = characteristics(keepers[21]!, keepers);
    if (r.status !== "ok") throw new Error("esperava características");
    expect(r.axes.map((a) => a.label)).toEqual(["Defesas", "Eficácia", "Golos sofridos", "Jogos sem sofrer", "Distribuição"]);
    expect(r.axes.find((a) => a.id === "golos_sofridos")!.percentile).toBeGreaterThanOrEqual(90);
    expect(r.strengths.some((h) => h.text.includes("guarda-redes"))).toBe(true);
  });
});
