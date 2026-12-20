import { describe, expect, it } from "vitest";
import { mapEvents, mapLineups, mapMatch, mapStatus, parseEventTime, parseScoreString } from "@/providers/highlightly/map";
import { HighlightlyProvider } from "@/providers/highlightly/provider";
import { hlEventListSchema, hlLineupsSchema, hlMatchSchema } from "@/providers/highlightly/schemas";
import { UNLIMITED_BUDGET } from "@/providers/http";
import { HL_DETAIL_7001, HL_EVENTS_7001, HL_LINEUPS, HL_MATCHES_501, HL_MATCHES_503, fakeFetch } from "../fixtures/fornecedores";

describe("Highlightly: estados, resultado e tempos", () => {
  it("converte as descrições documentadas", () => {
    expect(mapStatus("Not started").status).toBe("scheduled");
    expect(mapStatus("To be announced").status).toBe("time_tbd");
    expect(mapStatus("Half time").status).toBe("half_time");
    expect(mapStatus("Finished after penalties")).toEqual({ status: "finished", decided: "penalties" });
    expect(mapStatus("Awarded").status).toBe("awarded");
    expect(mapStatus("Algo novo").status).toBe("unknown");
  });

  it("lê «3 - 1» e «45+1»", () => {
    expect(parseScoreString("3 - 1")).toEqual({ home: 3, away: 1 });
    expect(parseScoreString(null)).toBeNull();
    expect(parseEventTime("45+1")).toEqual({ minute: 45, added: 1 });
    expect(parseEventTime("90")).toEqual({ minute: 90, added: null });
  });

  it("jogo decidido nos penáltis guarda o desempate à parte", () => {
    const m = mapMatch(hlMatchSchema.parse(HL_MATCHES_503.data[0]));
    expect(m).toMatchObject({ status: "finished", score: { home: 1, away: 1 }, penalties: { home: 4, away: 3 }, decidedBy: "penalties", winner: "home" });
  });
});

describe("Highlightly: eventos e onzes", () => {
  const events = hlEventListSchema.parse(HL_EVENTS_7001);
  const mapped = mapEvents(events, "11", "12");

  it("autogolo conta para a equipa adversária do jogador", () => {
    const own = mapped.find((e) => e.type === "own_goal");
    expect(own?.side).toBe("home");
    expect(own?.player?.name).toBe("Bruno Exemplo");
  });

  it("assistência «0» quer dizer sem assistência; descontos lidos do tempo", () => {
    expect(mapped[0]?.assist?.name).toBe("Tiago Fictício");
    expect(mapped[1]?.assist).toBeNull();
    expect(mapped.find((e) => e.type === "yellow_card")).toMatchObject({ minute: 45, addedTime: 1, side: "away" });
  });

  it("chaves estáveis e sem repetição dentro do jogo", () => {
    const keys = mapped.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(mapEvents(events, "11", "12").map((e) => e.key)).toEqual(keys);
  });

  it("onzes: 1.ª linha é o guarda-redes e a grelha segue a formação", () => {
    const [home] = mapLineups(hlLineupsSchema.parse(HL_LINEUPS));
    expect(home?.formation).toBe("4-3-3");
    expect(home?.starters).toHaveLength(11);
    expect(home?.starters[0]).toMatchObject({ position: "G", grid: "1:1", number: 1 });
    expect(home?.starters[10]).toMatchObject({ position: "A", grid: "4:3" });
    expect(home?.substitutes[0]?.grid).toBeNull();
  });
});

describe("Highlightly: pedidos", () => {
  it("detalhe com eventos e onzes em dois pedidos, com a chave só no cabeçalho", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const { fetch } = fakeFetch({
      "soccer.highlightly.net/matches/7001": { body: HL_DETAIL_7001 },
      "soccer.highlightly.net/lineups/7001": { body: HL_LINEUPS },
    });
    const spy = async (url: string, init?: RequestInit) => {
      seen.push({ url, headers: init?.headers as Record<string, string> });
      return fetch(url);
    };
    const provider = new HighlightlyProvider({ apiKey: "segredo-de-teste", budget: UNLIMITED_BUDGET, fetch: spy, sleep: async () => {} });
    const detail = await provider.matchDetail("7001", { lineups: true });
    expect(detail.match.score).toEqual({ home: 2, away: 1 });
    expect(detail.events?.length).toBe(4);
    expect(detail.lineups?.[0]?.starters.length).toBe(11);
    expect(seen.every((s) => !s.url.includes("segredo-de-teste"))).toBe(true);
    expect(seen[0]?.headers["x-rapidapi-key"]).toBe("segredo-de-teste");
  });

  it("lista de jogos guarda a mensagem do plano gratuito", async () => {
    const { fetch } = fakeFetch({ "soccer.highlightly.net/matches?date=2026-12-19&leagueId=501&limit=100&offset=0&timezone=Europe/Lisbon": { body: HL_MATCHES_501 } });
    const provider = new HighlightlyProvider({ apiKey: "x", budget: UNLIMITED_BUDGET, fetch, sleep: async () => {} });
    const matches = await provider.matchesByDate("2026-12-19", ["501"]);
    expect(matches).toHaveLength(2);
    expect(provider.lastPlanMessage).toContain("FREE tier");
  });
});

describe("Highlightly: jornadas e eliminatórias em português", () => {
  it("converte os textos conhecidos e deixa os outros como vieram", async () => {
    const { roundLabel } = await import("@/providers/highlightly/map");
    expect(roundLabel("Regular Season - 15")).toEqual({ round: "Jornada 15", matchday: 15 });
    expect(roundLabel("Quarter-finals")).toEqual({ round: "Quartos de final", matchday: null });
    expect(roundLabel("Round of 16")).toEqual({ round: "Oitavos de final", matchday: null });
    expect(roundLabel("Final")).toEqual({ round: "Final", matchday: null });
    expect(roundLabel("Algo novo")).toEqual({ round: "Algo novo", matchday: null });
    expect(roundLabel(null)).toEqual({ round: null, matchday: null });
  });
});

describe("Highlightly: onzes ainda por publicar", () => {
  it("um lado sem titulares não se devolve (volta a pedir-se mais tarde)", () => {
    const partial = { ...HL_LINEUPS, awayTeam: { ...HL_LINEUPS.awayTeam, initialLineup: [], substitutes: [] } };
    const lineups = mapLineups(hlLineupsSchema.parse(partial));
    expect(lineups.map((l) => l.side)).toEqual(["home"]);
  });
});
