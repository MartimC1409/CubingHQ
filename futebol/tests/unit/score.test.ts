import { describe, expect, it } from "vitest";
import {
  aggregateForSecondLeg,
  decidedByFrom,
  formatScore,
  redCardsFromEvents,
  scoreFromEvents,
  shootoutFromEvents,
  winnerOf,
} from "@/domain/score";
import type { MatchEvent } from "@/domain/types";

type Ev = Pick<MatchEvent, "type" | "cancelled" | "side">;
const ev = (type: MatchEvent["type"], side: "home" | "away", cancelled = false): Ev => ({ type, side, cancelled });

describe("resultado a partir dos eventos (secção 9)", () => {
  it("golo anulado pelo VAR depois de notificado deixa de contar", () => {
    const events = [ev("goal", "home"), ev("goal", "home", true), ev("goal_disallowed", "home")];
    expect(scoreFromEvents(events)).toEqual({ home: 1, away: 0 });
  });

  it("autogolo conta para a equipa a quem o golo é atribuído", () => {
    // Convenção: side = equipa a quem o golo conta (o jogador é da equipa adversária).
    expect(scoreFromEvents([ev("own_goal", "away"), ev("goal", "home")])).toEqual({ home: 1, away: 1 });
  });

  it("penálti falhado não soma e penálti convertido soma", () => {
    expect(scoreFromEvents([ev("penalty_missed", "home"), ev("penalty_goal", "away")])).toEqual({ home: 0, away: 1 });
  });

  it("o desempate por penáltis não soma ao resultado do jogo", () => {
    const events = [
      ev("goal", "home"),
      ev("goal", "away"),
      ev("shootout_scored", "home"),
      ev("shootout_scored", "away"),
      ev("shootout_missed", "away"),
      ev("shootout_scored", "home"),
    ];
    expect(scoreFromEvents(events)).toEqual({ home: 1, away: 1 });
    expect(shootoutFromEvents(events)).toEqual({ home: 2, away: 1 });
    expect(shootoutFromEvents([ev("goal", "home")])).toBeNull();
  });

  it("cartões vermelhos incluem o segundo amarelo e ignoram cartões anulados", () => {
    const events = [ev("red_card", "home"), ev("second_yellow", "away"), ev("red_card", "away", true), ev("yellow_card", "home")];
    expect(redCardsFromEvents(events)).toEqual({ home: 1, away: 1 });
  });
});

describe("vencedor e forma de decisão", () => {
  it("empate no jogo decidido nos penáltis tem vencedor pelo desempate", () => {
    expect(winnerOf({ home: 1, away: 1 }, { home: 4, away: 5 })).toBe("away");
    expect(winnerOf({ home: 2, away: 1 }, null)).toBe("home");
    expect(winnerOf({ home: 0, away: 0 }, null)).toBe("draw");
    expect(winnerOf(null, null)).toBeNull();
  });

  it("decidedBy segue penáltis > prolongamento > tempo regulamentar", () => {
    expect(decidedByFrom({ extraTimePlayed: true, penalties: { home: 3, away: 2 } })).toBe("penalties");
    expect(decidedByFrom({ extraTimePlayed: true, penalties: null })).toBe("extra_time");
    expect(decidedByFrom({ extraTimePlayed: false, penalties: null })).toBe("regular");
  });

  it("formata com travessão e mostra «–» sem resultado", () => {
    expect(formatScore({ home: 2, away: 1 })).toBe("2–1");
    expect(formatScore(null)).toBe("–");
  });
});

describe("eliminatória a duas mãos (sem regra fixa de golos fora)", () => {
  const a = { id: "a", name: "A", shortName: "A", slug: "a" };
  const b = { id: "b", name: "B", shortName: "B", slug: "b" };
  const leg = (home: typeof a, away: typeof a, h: number, w: number) => ({ home, away, score: { home: h, away: w } }) as never;

  it("soma as duas mãos do ponto de vista do jogo da 2.ª mão", () => {
    // 1.ª mão: A 2–1 B; 2.ª mão: B 1–0 A → agregado (B casa) 2–2.
    expect(aggregateForSecondLeg(leg(a, b, 2, 1), leg(b, a, 1, 0))).toEqual({ home: 2, away: 2 });
  });

  it("não decide por golos fora: o agregado empatado fica empatado", () => {
    const agg = aggregateForSecondLeg(leg(a, b, 1, 1), leg(b, a, 0, 0));
    expect(agg).toEqual({ home: 1, away: 1 });
  });

  it("recusa mãos entre equipas diferentes", () => {
    const c = { ...a, id: "c" };
    expect(() => aggregateForSecondLeg(leg(a, b, 1, 0), leg(c, a, 0, 0))).toThrow();
  });

  it("sem resultado numa das mãos não há agregado", () => {
    expect(aggregateForSecondLeg({ home: a, away: b, score: null } as never, leg(b, a, 1, 0))).toBeNull();
  });
});
