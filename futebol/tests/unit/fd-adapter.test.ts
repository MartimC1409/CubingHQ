import { describe, expect, it } from "vitest";
import { mapMatch, mapScore, mapStatus, parseForm } from "@/providers/football-data-org/map";
import { FootballDataOrgProvider } from "@/providers/football-data-org/provider";
import { fdMatchSchema } from "@/providers/football-data-org/schemas";
import { UNLIMITED_BUDGET } from "@/providers/http";
import { ProviderShapeError } from "@/providers/types";
import { FD_SEASON_MATCHES, FD_STANDINGS, FD_TEAMS, fakeFetch, fdMatch } from "../fixtures/fornecedores";

const parse = (raw: unknown) => fdMatchSchema.parse(raw);
const noSleep = async () => {};

describe("football-data.org: estados e resultado", () => {
  it("SCHEDULED é hora por definir e TIMED é hora marcada", () => {
    expect(mapStatus(parse(fdMatch(1, "2027-01-01T00:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "SCHEDULED")))).toBe("time_tbd");
    expect(mapStatus(parse(fdMatch(1, "2027-01-01T20:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "TIMED")))).toBe("scheduled");
  });

  it("IN_PLAY sem resultado ao intervalo é 1.ª parte; com ele é 2.ª parte", () => {
    const first = fdMatch(1, "2026-12-20T15:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "IN_PLAY", { duration: "REGULAR", fullTime: { home: 0, away: 0 }, halfTime: { home: null, away: null } });
    const second = fdMatch(1, "2026-12-20T15:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "IN_PLAY", { duration: "REGULAR", fullTime: { home: 1, away: 0 }, halfTime: { home: 0, away: 0 } });
    expect(mapStatus(parse(first))).toBe("first_half");
    expect(mapStatus(parse(second))).toBe("second_half");
    expect(mapStatus(parse({ ...second, status: "PAUSED" }))).toBe("half_time");
  });

  it("desempate por penáltis: fullTime inclui os penáltis, o nosso resultado não", () => {
    // Exemplo da documentação «Dealing with scores»: fullTime 7–6, regularTime 1–1, extraTime 0–0, penalties 6–5.
    const r = mapScore({ winner: "HOME_TEAM", duration: "PENALTY_SHOOTOUT", fullTime: { home: 7, away: 6 }, halfTime: { home: 0, away: 1 }, regularTime: { home: 1, away: 1 }, extraTime: { home: 0, away: 0 }, penalties: { home: 6, away: 5 } });
    expect(r.score).toEqual({ home: 1, away: 1 });
    expect(r.penalties).toEqual({ home: 6, away: 5 });
    // Sem regularTime: subtrai os penáltis ao fullTime.
    const r2 = mapScore({ winner: "AWAY_TEAM", duration: "PENALTY_SHOOTOUT", fullTime: { home: 5, away: 6 }, penalties: { home: 3, away: 4 } });
    expect(r2.score).toEqual({ home: 2, away: 2 });
  });

  it("jogo terminado: vencedor, decisão e jornada", () => {
    const m = mapMatch(parse(FD_SEASON_MATCHES.matches[2]));
    expect(m).toMatchObject({
      status: "finished",
      score: { home: 2, away: 1 },
      halfTime: { home: 1, away: 0 },
      winner: "home",
      decidedBy: "regular",
      round: "Jornada 15",
      seasonLabel: "2026/27",
      kickoffTimeKnown: true,
      ref: { source: "football-data.org", id: "1003" },
    });
  });

  it("jogo adiado não mostra resultado e jogo sem equipas definidas é ignorado", () => {
    const postponed = fdMatch(9, "2026-12-20T15:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "POSTPONED", { duration: "REGULAR", fullTime: { home: 0, away: 0 } });
    expect(mapMatch(parse(postponed))?.score).toBeNull();
    const tbd = fdMatch(10, "2027-03-01T20:00:00Z", { ...FD_TEAMS.ventania, id: null as unknown as number, name: null as unknown as string }, FD_TEAMS.serra, "TIMED");
    expect(mapMatch(parse(tbd))).toBeNull();
  });

  it("forma: converte W/D/L para V/E/D em ordem cronológica", () => {
    expect(parseForm("W,L,D", true)).toEqual(["E", "D", "V"]);
    expect(parseForm("W,L,D", false)).toEqual(["V", "D", "E"]);
    expect(parseForm("", true)).toBeNull();
  });
});

describe("football-data.org: pedidos", () => {
  it("jogos de um dia: dateTo é exclusivo, por isso pede até ao dia seguinte", async () => {
    const day = "2026-12-19";
    const { fetch, calls } = fakeFetch({
      [`api.football-data.org/v4/matches?competitions=9001&dateFrom=${day}&dateTo=2026-12-20`]: { body: FD_SEASON_MATCHES },
    });
    const provider = new FootballDataOrgProvider({ apiKey: "chave-de-teste", budget: UNLIMITED_BUDGET, fetch, sleep: noSleep });
    const matches = await provider.matchesByDate(day, ["9001"]);
    expect(calls).toEqual([`api.football-data.org/v4/matches?competitions=9001&dateFrom=${day}&dateTo=2026-12-20`]);
    expect(matches.length).toBe(5);
  });

  it("classificação com tabelas total e casa", async () => {
    const { fetch } = fakeFetch({ "api.football-data.org/v4/competitions/9001/standings": { body: FD_STANDINGS } });
    const provider = new FootballDataOrgProvider({ apiKey: "x", budget: UNLIMITED_BUDGET, fetch, sleep: noSleep });
    const tables = await provider.standings("9001");
    expect(tables.map((t) => t.type)).toEqual(["total", "home"]);
    expect(tables[0]!.rows[1]).toMatchObject({ position: 2, points: 4, goalDifference: -1, form: ["E", "D", "V"] });
  });

  it("resposta com forma inesperada dá erro claro", async () => {
    const { fetch } = fakeFetch({ "api.football-data.org/v4/competitions/9001/standings": { body: { standings: "?" } } });
    const provider = new FootballDataOrgProvider({ apiKey: "x", budget: UNLIMITED_BUDGET, fetch, sleep: noSleep });
    await expect(provider.standings("9001")).rejects.toBeInstanceOf(ProviderShapeError);
  });
});

describe("football-data.org: fases, grupos e jornadas em português", () => {
  it("traduz fases e grupos e só fala em jornada nas fases por pontos", async () => {
    const { stageLabel, groupLabel } = await import("@/providers/football-data-org/map");
    expect(stageLabel("REGULAR_SEASON")).toBe("Fase regular");
    expect(stageLabel("LAST_16")).toBe("Oitavos de final");
    expect(stageLabel("SOME_NEW_STAGE")).toBe("Some new stage");
    expect(groupLabel("GROUP_A")).toBe("Grupo A");
    expect(groupLabel("Group b")).toBe("Grupo B");
    const ko = mapMatch(parse({ ...fdMatch(20, "2027-03-10T20:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "TIMED"), stage: "QUARTER_FINALS", matchday: null }));
    expect(ko).toMatchObject({ stage: "Quartos de final", round: "Quartos de final", matchday: null });
    const group = mapMatch(parse({ ...fdMatch(21, "2026-10-01T19:00:00Z", FD_TEAMS.ventania, FD_TEAMS.serra, "TIMED"), stage: "GROUP_STAGE", group: "GROUP_C", matchday: 2 }));
    expect(group).toMatchObject({ stage: "Fase de grupos", group: "Grupo C", round: "Jornada 2" });
  });
});
