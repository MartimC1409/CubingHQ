import { describe, expect, it } from "vitest";
import { resolveTrust, type ResultSubmission } from "@/domain/trust";

let n = 0;
const sub = (userId: string, home: number, away: number, clubSide: "home" | "away" | null = null, minute = 0): ResultSubmission => ({
  id: `s${++n}`,
  userId,
  clubSide,
  score: { home, away },
  submittedAt: new Date(Date.UTC(2026, 11, 20, 17, minute)).toISOString(),
});

describe("modelo de confiança dos resultados distritais (secção 3.4)", () => {
  it("uma submissão: não confirmado e não conta para a classificação", () => {
    const d = resolveTrust([sub("u1", 2, 1)]);
    expect(d).toMatchObject({ status: "nao_confirmado", score: { home: 2, away: 1 }, countsForStandings: false });
  });

  it("três contas independentes com o mesmo resultado: confirmado pela comunidade", () => {
    const d = resolveTrust([sub("u1", 2, 1), sub("u2", 2, 1), sub("u3", 2, 1)]);
    expect(d).toMatchObject({ status: "confirmado_comunidade", confirmations: 3, countsForStandings: true });
  });

  it("a mesma conta a submeter três vezes conta uma só vez", () => {
    const d = resolveTrust([sub("u1", 2, 1, null, 1), sub("u1", 2, 1, null, 2), sub("u1", 2, 1, null, 3)]);
    expect(d.status).toBe("nao_confirmado");
    expect(d.confirmations).toBe(1);
  });

  it("dois utilizadores com resultados diferentes: nada confirmado, duas versões", () => {
    const d = resolveTrust([sub("u1", 2, 1), sub("u2", 1, 1)]);
    expect(d).toMatchObject({ status: "nao_confirmado", distinctVersions: 2, countsForStandings: false });
  });

  it("um clube submete: confirmado pelo clube", () => {
    const d = resolveTrust([sub("c1", 0, 3, "home")]);
    expect(d).toMatchObject({ status: "confirmado_clube", countsForStandings: true });
  });

  it("os dois clubes divergem: em disputa e moderação", () => {
    const d = resolveTrust([sub("c1", 1, 0, "home"), sub("c2", 1, 1, "away")]);
    expect(d).toMatchObject({ status: "em_disputa", needsModeration: true, countsForStandings: false });
  });

  it("clube contra consenso da comunidade: em disputa (decisão D10)", () => {
    const d = resolveTrust([sub("u1", 2, 2), sub("u2", 2, 2), sub("u3", 2, 2), sub("c1", 3, 2, "home")]);
    expect(d.status).toBe("em_disputa");
  });

  it("resultado oficial prevalece sobre tudo", () => {
    const d = resolveTrust([sub("c1", 1, 0, "home"), sub("c2", 1, 1, "away")], { score: { home: 1, away: 0 }, confirmedBy: "admin", confirmedAt: "2026-12-21T10:00:00Z" });
    expect(d).toMatchObject({ status: "oficial", score: { home: 1, away: 0 }, countsForStandings: true, needsModeration: false });
  });

  it("sem submissões não há estado", () => {
    expect(resolveTrust([]).status).toBeNull();
  });
});
