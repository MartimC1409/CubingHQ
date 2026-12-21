import { describe, expect, it } from "vitest";
import { RATING_FORMULA, RATING_V1, type RatingFormula } from "@/config/rating";
import { bestByRating, ownRating, ratingQuantity, withRatings } from "@/domain/rating";
import type { PlayerMatchStats, PlayerStatKey } from "@/domain/types";

type Stats = Partial<Record<PlayerStatKey, number | null>>;

const MIDFIELDER: Stats = {
  minutes: 90,
  goals: 0,
  assists: 0,
  passes_total: 50,
  passes_accurate: 45,
  tackles: 2,
  duels_won: 6,
};

function player(id: string, stats: Stats, rating: PlayerMatchStats["rating"] = null): PlayerMatchStats {
  return { player: { id, slug: id, name: id, shortName: id }, side: "home", position: "M", rating, stats };
}

describe("rating próprio (secção 6.1)", () => {
  it("a fórmula em vigor é a v1, base 6,0, mínimo de 15 minutos", () => {
    expect(RATING_FORMULA).toBe(RATING_V1);
    expect(RATING_V1.base).toBe(6);
    expect(RATING_V1.minMinutes).toBe(15);
  });

  it("é uma função pura: os mesmos dados dão sempre o mesmo número", () => {
    const a = ownRating({ position: "M", stats: MIDFIELDER, source: "highlightly" });
    const b = ownRating({ position: "M", stats: { ...MIDFIELDER }, source: "highlightly" });
    expect(a).toEqual(b);
    expect(a.rating).toEqual({ value: expect.any(Number), kind: "proprio", source: "highlightly", formulaVersion: "1" });
  });

  it("soma à base o produto de cada grandeza pelo peso da posição", () => {
    const { rating, contributions } = ownRating({ position: "M", stats: MIDFIELDER, source: "demo" });
    const w = RATING_V1.weights.M;
    const expected = 6 + 45 * w.passes_accurate! + 5 * w.passes_missed! + 2 * w.tackles! + 6 * w.duels_won!;
    expect(rating!.value).toBe(Math.round(expected * 10) / 10);
    expect(contributions.map((c) => c.term).sort()).toEqual(["duels_won", "passes_accurate", "passes_missed", "tackles"]);
  });

  it("um golo vale mais a um defesa do que a um avançado", () => {
    const stats = { ...MIDFIELDER, goals: 1 };
    const defender = ownRating({ position: "D", stats, source: "demo" }).rating!.value;
    const forward = ownRating({ position: "A", stats, source: "demo" }).rating!.value;
    const base = (pos: "D" | "A") => ownRating({ position: pos, stats: MIDFIELDER, source: "demo" }).rating!.value;
    expect(defender - base("D")).toBeGreaterThan(forward - base("A"));
  });

  it("menos de 15 minutos: sem rating («–»)", () => {
    const r = ownRating({ position: "M", stats: { ...MIDFIELDER, minutes: 14 }, source: "demo" });
    expect(r.rating).toBeNull();
    expect(r.unavailable).toBe("minutos");
    expect(ownRating({ position: "M", stats: { ...MIDFIELDER, minutes: 15 }, source: "demo" }).rating).not.toBeNull();
  });

  it("sem uma estatística obrigatória da posição: sem rating, nunca um número inventado", () => {
    const { tackles: _omit, ...withoutTackles } = MIDFIELDER;
    expect(ownRating({ position: "M", stats: withoutTackles, source: "demo" })).toMatchObject({ rating: null, unavailable: "dados" });
    expect(ownRating({ position: "M", stats: { ...MIDFIELDER, duels_won: null }, source: "demo" }).unavailable).toBe("dados");
    expect(ownRating({ position: null, stats: MIDFIELDER, source: "demo" }).unavailable).toBe("posicao");
  });

  it("guarda-redes: defesas e golos sofridos; jogo sem sofrer só com 60 minutos", () => {
    const keeper: Stats = { minutes: 90, saves: 5, goals_conceded: 0 };
    const r = ownRating({ position: "G", stats: keeper, source: "demo" });
    const w = RATING_V1.weights.G;
    expect(r.rating!.value).toBe(Math.round((6 + 5 * w.saves! + w.clean_sheet!) * 10) / 10);
    expect(ratingQuantity("clean_sheet", { minutes: 59, goals_conceded: 0 })).toBe(0);
    expect(ratingQuantity("clean_sheet", { minutes: 60, goals_conceded: 0 })).toBe(1);
    expect(ratingQuantity("clean_sheet", { minutes: 90 })).toBeNull();
    expect(ownRating({ position: "G", stats: { minutes: 90, saves: 3 }, source: "demo" }).unavailable).toBe("dados");
  });

  it("grandezas derivadas nunca ficam negativas, mesmo com dados incoerentes", () => {
    expect(ratingQuantity("passes_missed", { passes_total: 10, passes_accurate: 12 })).toBe(0);
    expect(ratingQuantity("shots_off_target", { shots_total: 3 })).toBeNull();
  });

  it("fica dentro da escala 1–10 e arredonda a uma casa decimal", () => {
    const huge = ownRating({ position: "A", stats: { ...MIDFIELDER, goals: 9, assists: 5 }, source: "demo" }).rating!;
    expect(huge.value).toBe(10);
    const awful = ownRating({ position: "D", stats: { ...MIDFIELDER, red_cards: 1, yellow_cards: 1, passes_accurate: 0, duels_total: 30, duels_won: 0, goals_conceded: 6 }, source: "demo" }).rating!;
    expect(awful.value).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(awful.value * 10)).toBe(true);
  });

  it("outra versão da fórmula identifica-se pela versão", () => {
    const v2: RatingFormula = { ...RATING_V1, version: "2", base: 6.5 };
    const r = ownRating({ position: "M", stats: MIDFIELDER, source: "demo" }, v2).rating!;
    expect(r.formulaVersion).toBe("2");
    expect(r.value).toBeGreaterThan(ownRating({ position: "M", stats: MIDFIELDER, source: "demo" }).rating!.value);
  });

  it("numa tabela de jogo nunca se misturam ratings da fonte e nossos", () => {
    const provider = { value: 7.2, kind: "fornecedor" as const, source: "highlightly" as const, formulaVersion: null };
    const mixed = withRatings([player("a", MIDFIELDER, provider), player("b", MIDFIELDER)], "highlightly");
    expect(mixed.map((p) => p.rating?.kind ?? null)).toEqual(["fornecedor", null]);
    const ours = withRatings([player("a", MIDFIELDER), player("b", { ...MIDFIELDER, minutes: 10 })], "highlightly");
    expect(ours.map((p) => p.rating?.kind ?? null)).toEqual(["proprio", null]);
  });

  it("melhor jogador só quando não há empate no topo", () => {
    const r = (value: number) => ({ value, kind: "proprio" as const, source: "demo" as const, formulaVersion: "1" });
    expect(bestByRating([player("a", {}, r(7.1)), player("b", {}, r(7.4))])?.player.id).toBe("b");
    expect(bestByRating([player("a", {}, r(7.4)), player("b", {}, r(7.4))])).toBeNull();
    expect(bestByRating([player("a", {})])).toBeNull();
  });
});
