import { describe, expect, it } from "vitest";
import { hasScoreToShow, isLive, liveClockLabel, STATUS_INFO } from "@/domain/status";
import type { MatchStatus } from "@/domain/types";
import { initials, normalizeForSearch, slugify } from "@/lib/text";

describe("estados do jogo (secção 5.2)", () => {
  it("os 13 estados pedidos têm etiqueta em português de Portugal", () => {
    const required: MatchStatus[] = ["scheduled", "first_half", "half_time", "second_half", "extra_time", "penalties", "finished", "postponed", "suspended", "interrupted", "cancelled", "walkover", "time_tbd"];
    for (const s of required) expect(STATUS_INFO[s].label.length).toBeGreaterThan(0);
    expect(STATUS_INFO.half_time.label).toBe("Intervalo");
    expect(STATUS_INFO.walkover.label).toBe("Falta de comparência");
    expect(STATUS_INFO.time_tbd.label).toBe("Hora por definir");
  });

  it("minuto com descontos e estados sem relógio", () => {
    expect(liveClockLabel({ status: "first_half", minute: 45, addedTime: 2 })).toBe("45+2'");
    expect(liveClockLabel({ status: "second_half", minute: 67, addedTime: null })).toBe("67'");
    expect(liveClockLabel({ status: "half_time", minute: 45, addedTime: null })).toBe(STATUS_INFO.half_time.short);
  });

  it("resultado só aparece quando o jogo começou", () => {
    expect(hasScoreToShow({ status: "scheduled", score: null })).toBe(false);
    expect(hasScoreToShow({ status: "postponed", score: { home: 0, away: 0 } })).toBe(false);
    expect(hasScoreToShow({ status: "suspended", score: { home: 1, away: 0 } })).toBe(true);
    expect(isLive("penalties")).toBe(true);
  });
});

describe("texto", () => {
  it("pesquisa tolerante a acentos", () => {
    expect(normalizeForSearch("Guimarães")).toBe("guimaraes");
    expect(normalizeForSearch("  Vitória S.C. ")).toBe("vitoria s c");
  });

  it("slugs e iniciais do escudo genérico", () => {
    expect(slugify("Taça de Portugal & Liga")).toBe("taca-de-portugal-e-liga");
    expect(initials("Clube Desportivo da Ventania")).toBe("CDV");
    expect(initials("Ventania")).toBe("VEN");
  });
});
