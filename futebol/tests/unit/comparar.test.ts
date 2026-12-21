import { describe, expect, it } from "vitest";
import {
  MAX_PLAYERS,
  comparableRatings,
  parsePlayerParams,
  playerComparisonWarnings,
  playerParams,
  rankPercentile,
  teamComparisonWarnings,
} from "@/domain/comparar";
import { summarize, type Appearance, type SeasonLine } from "@/domain/epoca";
import type { TeamSeasonStats } from "@/domain/equipa";
import type { CompetitionRef, PositionGroup, Rating, TeamRef } from "@/domain/types";

const LIGA: CompetitionRef = { id: "c1", slug: "liga", name: "Liga", shortName: "Liga", area: "Portugal", scope: "portugal", coverage: "A" };
const TACA: CompetitionRef = { ...LIGA, id: "c2", slug: "taca", name: "Taça", shortName: "Taça" };
const SEGUNDA: CompetitionRef = { ...LIGA, id: "c3", slug: "segunda", name: "Segunda", shortName: "Segunda", coverage: "B" };
const TEAM: TeamRef = { id: "t1", slug: "t1", name: "Equipa", shortName: "Equipa", tla: null, colors: null };

function line(name: string, position: PositionGroup, minutes: number, opts: { competition?: CompetitionRef; season?: string; rating?: Rating | null } = {}): SeasonLine {
  const competition = opts.competition ?? LIGA;
  const appearance: Appearance = {
    match: { id: `m-${name}`, slug: `m-${name}`, kickoff: "2026-10-01T18:00:00Z", competition, seasonId: opts.season ?? "s1", seasonLabel: opts.season ?? "2026/27", round: null, matchday: 1 },
    team: TEAM,
    opponent: { ...TEAM, id: "t2", slug: "t2" },
    side: "home",
    score: { home: 1, away: 0 },
    started: true,
    position,
    rating: opts.rating === undefined ? null : opts.rating,
    stats: { minutes },
  };
  return {
    player: { id: name, slug: name, name, shortName: name },
    team: TEAM,
    competition,
    seasonId: opts.season ?? "s1",
    seasonLabel: opts.season ?? "2026/27",
    position,
    summary: summarize([appearance]),
  };
}

const own: Rating = { value: 7, kind: "proprio", source: "demo", formulaVersion: "1" };
const provider: Rating = { value: 7, kind: "fornecedor", source: "highlightly", formulaVersion: null };

describe("avisos do comparador de jogadores", () => {
  it("mesma posição, competição e época, com minutos: sem avisos", () => {
    expect(playerComparisonWarnings([line("a", "M", 900), line("b", "M", 1200)])).toEqual([]);
  });

  it("guarda-redes contra jogador de campo tem aviso próprio (e não o de posições)", () => {
    const kinds = playerComparisonWarnings([line("a", "G", 900), line("b", "D", 900)]).map((w) => w.kind);
    expect(kinds).toContain("guarda-redes");
    expect(kinds).not.toContain("posicoes");
  });

  it("posições diferentes, poucos minutos, competições de nível diferente e épocas diferentes", () => {
    const warnings = playerComparisonWarnings([line("a", "A", 300), line("b", "M", 900, { competition: SEGUNDA, season: "2025/26" })]);
    const byKind = Object.fromEntries(warnings.map((w) => [w.kind, w.text]));
    expect(byKind.posicoes).toMatch(/avançado e médio/);
    expect(byKind.minutos).toMatch(/a \(300\)/);
    expect(byKind.nivel).toMatch(/Liga e Segunda/);
    expect(byKind.epocas).toBeDefined();
  });

  it("competições diferentes do mesmo nível: aviso mais brando", () => {
    const kinds = playerComparisonWarnings([line("a", "M", 900), line("b", "M", 900, { competition: TACA })]).map((w) => w.kind);
    expect(kinds).toEqual(["competicoes"]);
  });

  it("ratings de tipos diferentes não se comparam e saem da tabela", () => {
    const mixed = [line("a", "M", 900, { rating: own }), line("b", "M", 900, { rating: provider })];
    expect(playerComparisonWarnings(mixed).map((w) => w.kind)).toContain("rating");
    expect(comparableRatings(mixed)).toBe(false);
    expect(comparableRatings([line("a", "M", 900, { rating: own }), line("b", "M", 900, { rating: { ...own, value: 6.5 } })])).toBe(true);
    expect(comparableRatings([line("a", "M", 900), line("b", "M", 900)])).toBe(false);
    expect(comparableRatings([line("a", "M", 900, { rating: own }), line("b", "M", 900, { rating: { ...own, formulaVersion: "2" } })])).toBe(false);
  });
});

describe("avisos do comparador de equipas", () => {
  const stats = (shortName: string, competition: CompetitionRef, played: number) =>
    ({ team: { ...TEAM, shortName }, competition, record: { total: { played } } }) as unknown as TeamSeasonStats;

  it("poucos jogos e competições de nível diferente", () => {
    const kinds = teamComparisonWarnings([stats("A", LIGA, 3), stats("B", SEGUNDA, 10)]).map((w) => w.kind);
    expect(kinds).toEqual(["nivel", "jogos"]);
    expect(teamComparisonWarnings([stats("A", LIGA, 10), stats("B", LIGA, 10)])).toEqual([]);
  });
});

describe("posição como percentil e endereço partilhável", () => {
  it("1.º = 100, último = 0; sem posição ou sem rivais = null", () => {
    expect(rankPercentile(1, 18)).toBe(100);
    expect(rankPercentile(18, 18)).toBe(0);
    expect(rankPercentile(10, 19)).toBe(50);
    expect(rankPercentile(null, 18)).toBeNull();
    expect(rankPercentile(1, 1)).toBeNull();
  });

  it("lê j=slug~competicao, ignora lixo e repetidos, no máximo 4", () => {
    expect(parsePlayerParams(undefined)).toEqual([]);
    expect(parsePlayerParams("joao-silva~liga")).toEqual([{ slug: "joao-silva", competition: "liga" }]);
    expect(parsePlayerParams(["a", "a~liga", "B<script>", "c~Liga!", "d", "e", "f"])).toEqual([
      { slug: "a", competition: null },
      { slug: "c", competition: null },
      { slug: "d", competition: null },
      { slug: "e", competition: null },
    ]);
    expect(parsePlayerParams(["a", "b", "c", "d", "e"]).length).toBe(MAX_PLAYERS);
  });

  it("ida e volta", () => {
    const entries = [
      { slug: "a", competition: "liga" },
      { slug: "b", competition: null },
    ];
    const qs = playerParams(entries);
    expect(qs).toBe("j=a~liga&j=b");
    expect(parsePlayerParams(new URLSearchParams(qs).getAll("j"))).toEqual(entries);
  });
});
