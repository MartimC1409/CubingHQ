import { describe, expect, it } from "vitest";
import { mergeMatches } from "@/domain/atualizacao";
import { formatDecimal, ratingLevel } from "@/domain/formato";
import { factualSummary } from "@/domain/resumo";
import { generateDemo } from "@/demo/gerador";
import type { Match } from "@/domain/types";

const ds = generateDemo(Date.parse("2026-12-19T18:40:00Z"));
const base = ds.matches.find((m) => m.score && m.competition.slug === "primeira-liga-demo")!;

function withScore(m: Match, home: number, away: number, version: number): Match {
  return { ...m, score: { home, away }, version };
}

describe("Atualização da lista (secção 8.6)", () => {
  it("anuncia um golo uma só vez e destaca a linha", () => {
    const announced = new Set<string>();
    const before = withScore(base, 0, 0, 5);
    const after = withScore(base, 1, 0, 6);
    const first = mergeMatches([before], [after], announced);
    expect(first.changed).toEqual([base.id]);
    expect(first.messages[0]).toMatch(/^Golo! .* 1–0 /);
    const again = mergeMatches([before], [after], announced);
    expect(again.changed).toEqual([]);
  });

  it("ignora versões antigas que chegam fora de ordem", () => {
    const current = withScore(base, 2, 0, 9);
    const stale = withScore(base, 1, 0, 7);
    const result = mergeMatches([current], [stale], new Set());
    expect(result.matches[0]?.score).toEqual({ home: 2, away: 0 });
  });

  it("golo anulado pelo VAR depois de anunciado: anuncia a correção", () => {
    const result = mergeMatches([withScore(base, 1, 1, 10)], [withScore(base, 1, 0, 11)], new Set());
    expect(result.messages[0]).toMatch(/^Golo anulado\./);
  });
});

describe("Formatação", () => {
  it("vírgula decimal e escala de ratings", () => {
    expect(formatDecimal(7.45)).toBe("7,5");
    expect([5.9, 6.0, 6.5, 7.0, 8.0].map(ratingLevel)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("Resumo factual", () => {
  it("2.ª mão com prolongamento e penáltis: diz só o que os dados dizem", () => {
    const leg2 = ds.matches.find((m) => m.competition.slug === "taca-demo" && m.leg === 2 && m.status === "finished")!;
    const text = factualSummary(ds.details.get(leg2.id)!)!;
    expect(text).toContain("venceu");
    expect(text).toContain("No agregado ficou 2–2.");
    expect(text).toContain("desempate por penáltis por 4–3");
  });

  it("jogo por começar não tem resumo", () => {
    const upcoming = ds.matches.find((m) => m.status === "scheduled")!;
    expect(factualSummary(ds.details.get(upcoming.id)!)).toBeNull();
  });

  it("distrital: indica o estado de confiança do resultado", () => {
    const pending = ds.matches.find((m) => m.trust === "nao_confirmado")!;
    expect(factualSummary(ds.details.get(pending.id)!)).toContain("não confirmado");
  });
});
