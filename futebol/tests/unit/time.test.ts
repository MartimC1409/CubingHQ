import { describe, expect, it } from "vitest";
import { addDays, dayKey, dayRangeUtc, dayStripLabel, formatLongDate, formatTime, isDayKey, offsetMinutes, relativeTime } from "@/domain/time";

const LX = "Europe/Lisbon";
const AZ = "Atlantic/Azores";

describe("datas em UTC, apresentação em Lisboa (secção 8.4)", () => {
  it("jogo às 23h30 que termina no dia seguinte pertence ao dia do início", () => {
    const kickoffWinter = "2026-12-19T23:30:00Z"; // inverno: Lisboa = UTC
    expect(dayKey(kickoffWinter, LX)).toBe("2026-12-19");
    expect(formatTime(kickoffWinter, LX)).toBe("23:30");
    const end = "2026-12-20T01:25:00Z";
    expect(dayKey(end, LX)).toBe("2026-12-20");
    const kickoffSummer = "2026-08-15T22:30:00Z"; // verão: Lisboa = UTC+1
    expect(dayKey(kickoffSummer, LX)).toBe("2026-08-15");
    expect(formatTime(kickoffSummer, LX)).toBe("23:30");
  });

  it("os Açores estão uma hora atrás do continente", () => {
    const t = Date.parse("2026-12-20T20:00:00Z");
    expect(offsetMinutes(t, LX)).toBe(0);
    expect(offsetMinutes(t, AZ)).toBe(-60);
    expect(formatTime("2026-12-20T20:00:00Z", AZ)).toBe("19:00");
    expect(dayKey("2026-12-20T00:30:00Z", AZ)).toBe("2026-12-19");
  });

  it("dia da mudança para a hora de verão tem 23 horas", () => {
    const { start, end } = dayRangeUtc("2026-03-29", LX);
    expect(start).toBe("2026-03-29T00:00:00.000Z");
    expect(end).toBe("2026-03-29T23:00:00.000Z");
  });

  it("dia da mudança para a hora de inverno tem 25 horas", () => {
    const { start, end } = dayRangeUtc("2026-10-25", LX);
    expect(start).toBe("2026-10-24T23:00:00.000Z");
    expect(end).toBe("2026-10-26T00:00:00.000Z");
  });

  it("dias civis e etiquetas da faixa de datas", () => {
    expect(isDayKey("2026-02-29")).toBe(false);
    expect(isDayKey("2028-02-29")).toBe(true);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(dayStripLabel("2026-12-20", "2026-12-20")).toEqual({ top: "Hoje", bottom: "20 dez." });
    expect(dayStripLabel("2026-12-19", "2026-12-20").top).toBe("Ontem");
    expect(dayStripLabel("2026-12-21", "2026-12-20").top).toBe("Amanhã");
    expect(dayStripLabel("2026-12-23", "2026-12-20").top).toBe("qua.");
    expect(formatLongDate("2026-12-20")).toBe("domingo, 20 de dezembro de 2026");
  });

  it("tempo relativo para «atualizado há X min»", () => {
    const now = Date.parse("2026-12-20T15:00:00Z");
    expect(relativeTime("2026-12-20T14:59:40Z", now)).toBe("agora mesmo");
    expect(relativeTime("2026-12-20T14:56:00Z", now)).toBe("há 4 min");
    expect(relativeTime("2026-12-20T12:30:00Z", now)).toBe("há 2 h");
    expect(relativeTime("2026-12-19T12:00:00Z", now)).toBe("há 1 dia");
  });
});
