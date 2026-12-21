import { describe, expect, it } from "vitest";
import { MemoryRepository } from "@/data/memoria";
import { competitionStats, hasMinors, hiddenPlayers } from "@/data/competicao";
import { knockoutRounds } from "@/domain/eliminatorias";
import { defaultRound, matchRounds } from "@/domain/jornadas";
import { generateDemo } from "@/demo/gerador";

const NOW = Date.parse("2026-12-19T19:00:00Z");
const repo = new MemoryRepository(generateDemo(NOW));

describe("formatos complexos na demonstração", () => {
  it("Taça Continental: fase de liga com zonas, play-off decidido (um nos penáltis) e quartos com as equipas certas", async () => {
    const page = (await repo.competitionPage("taca-continental-demo"))!;
    expect(page.stages.map((s) => s.kind)).toEqual(["league", "playoff", "knockout"]);
    const total = page.standings.filter((t) => t.type === "total");
    expect(total).toHaveLength(1);
    expect(total[0]!).toMatchObject({ stage: "Fase de liga" });
    expect(total[0]!.rows).toHaveLength(14);
    expect(total[0]!.rows.every((r) => r.played === 4)).toBe(true);
    const rounds = knockoutRounds(page.matches, page.stages);
    expect(rounds.map((r) => [r.name, r.ties.length])).toEqual([["Play-off", 4], ["Quartos de final", 4]]);
    expect(rounds[0]!.ties.every((t) => t.state === "terminada" && t.winner)).toBe(true);
    expect(rounds[0]!.ties.some((t) => t.decidedBy === "penaltis")).toBe(true);
    // Os quatro primeiros da fase de liga e os quatro vencedores do play-off estão nos quartos.
    const top4 = total[0]!.rows.slice(0, 4).map((r) => r.team.id);
    const qfTeams = rounds[1]!.ties.flatMap((t) => t.teams.map((x) => x.id));
    expect(qfTeams).toEqual(expect.arrayContaining([...top4, ...rounds[0]!.ties.map((t) => t.winner!.id)]));
    // A árvore junta cada eliminatória do play-off à dos quartos que alimenta.
    rounds[0]!.ties.forEach((t, i) => expect(rounds[1]!.ties[i]!.teams.map((x) => x.id)).toContain(t.winner!.id));
  });

  it("Taça Demo: quartos num só jogo (prolongamento e penáltis) e meias a duas mãos, em árvore", async () => {
    const page = (await repo.competitionPage("taca-demo"))!;
    const rounds = knockoutRounds(page.matches, page.stages);
    expect(rounds.map((r) => r.name)).toEqual(["Quartos de final", "Meias-finais"]);
    expect(rounds[0]!.ties.map((t) => t.decidedBy).sort()).toEqual(["penaltis", "prolongamento", "resultado", "resultado"]);
    expect(rounds[1]!.ties[0]).toMatchObject({ decidedBy: "penaltis", state: "terminada" });
    expect(page.standings).toEqual([]);
  });

  it("Campeonato Nacional: duas séries na 1.ª fase e fase de subida com metade dos pontos transportada", async () => {
    const page = (await repo.competitionPage("campeonato-nacional-demo"))!;
    const total = page.standings.filter((t) => t.type === "total");
    expect(total.map((t) => [t.stage, t.group])).toEqual([["1.ª fase", "Série A"], ["1.ª fase", "Série B"], ["Fase de subida", null]]);
    const series = total.slice(0, 2);
    const subida = total[2]!;
    expect(subida.rows).toHaveLength(6);
    for (const row of subida.rows) {
      const first = series.flatMap((t) => t.rows).find((r) => r.team.id === row.team.id)!;
      expect(first.position).toBeLessThanOrEqual(3);
      expect(row.pointsAdjustment).toBe(Math.ceil(first.points / 2));
      expect(row.note).toMatch(/Metade dos/);
    }
    // Vistas casa, fora e forma para cada tabela.
    expect(page.standings.filter((t) => t.group === "Série A").map((t) => t.type)).toEqual(["total", "home", "away", "form"]);
  });

  it("rankings: marcadores e cartões só de jogos com eventos completos; onze com o rating da fonte na Primeira e o nosso na Segunda", async () => {
    const primeira = (await repo.competitionPage("primeira-liga-demo"))!;
    expect(primeira.stats!.withEvents).toBe(primeira.stats!.finished);
    expect(primeira.stats!.scorers.length).toBeGreaterThan(0);
    expect(primeira.stats!.ratings).toMatchObject({ kind: "fornecedor" });
    const onze = primeira.stats!.rounds.at(-1)!;
    expect(onze.onze).toMatchObject({ status: "ok", kind: "fornecedor" });
    const segunda = (await repo.competitionPage("segunda-liga-demo"))!;
    expect(segunda.stats!.ratings).toMatchObject({ kind: "proprio", formulaVersion: "1" });
    // Distrital: sem marcadores (a comunidade só envia o resultado) e só resultados confirmados contam.
    const distrital = (await repo.competitionPage("divisao-de-honra-demo"))!;
    expect(distrital.stats!.withEvents).toBe(0);
    expect(distrital.stats!.scorers).toEqual([]);
    const confirmed = distrital.matches.filter((m) => m.status === "finished" && ["confirmado_comunidade", "confirmado_clube", "oficial"].includes(m.trust ?? ""));
    expect(distrital.stats!.finished).toBe(confirmed.length);
  });
});

describe("jornadas e proteção de menores", () => {
  it("jornadas por ordem cronológica, com a fase à frente quando há várias e grupos separados", async () => {
    const nacional = (await repo.competitionPage("campeonato-nacional-demo"))!;
    const rounds = matchRounds(nacional.matches);
    expect(rounds[0]).toMatchObject({ key: "1-fase-jornada-1", label: "1.ª fase · Jornada 1" });
    expect(rounds[0]!.groups.map((g) => g.group)).toEqual(["Série A", "Série B"]);
    expect(rounds.at(-1)!.label).toBe("Fase de subida · Jornada 5");
    // Hoje há jogos da 3.ª jornada da fase de subida a decorrer.
    expect(defaultRound(rounds)!.label).toBe("Fase de subida · Jornada 3");
    const continental = matchRounds((await repo.competitionPage("taca-continental-demo"))!.matches);
    // «Play-off» é a fase e a ronda ao mesmo tempo: não se repete.
    expect(continental.map((r) => r.label)).toEqual(["Fase de liga · Jornada 1", "Fase de liga · Jornada 2", "Fase de liga · Jornada 3", "Fase de liga · Jornada 4", "Play-off", "Quartos de final"]);
    expect(new Set(continental.map((r) => r.key)).size).toBe(continental.length);
  });

  it("uma competição de formação só tem números de equipas: sem marcadores, ratings nem onze", async () => {
    const primeira = (await repo.competitionPage("primeira-liga-demo"))!;
    const ds = generateDemo(NOW);
    const competition = ds.competitions.find((c) => c.slug === "primeira-liga-demo")!;
    expect(hasMinors("sub19")).toBe(true);
    expect(hasMinors("senior")).toBe(false);
    expect(hiddenPlayers({ ageGroup: "senior", coverage: "D" })).toBe("comunidade");
    expect(hiddenPlayers({ ageGroup: "senior", coverage: "B" })).toBeNull();
    const stats = competitionStats({
      matches: primeira.matches,
      eventsOf: (id) => ds.details.get(id)?.events ?? null,
      counts: () => true,
      lines: [],
      appearances: [],
      teams: primeira.stats!.teams,
      hidePlayers: hiddenPlayers({ ageGroup: "formacao", coverage: "A" }) !== null,
    })!;
    expect(competition.ageGroup).toBe("senior");
    expect(stats).toMatchObject({ scorers: [], assists: [], cards: [], ratings: null, rounds: [] });
    expect(stats.cleanSheets.length).toBeGreaterThan(0);
    expect(stats.withEvents).toBe(primeira.stats!.withEvents);
  });
});
