import { describe, expect, it } from "vitest";
import { withPendingMatches } from "@/data/esquemas";
import { enrichLineups, resultFor, teamForm } from "@/data/forma";
import { areaName } from "@/domain/area";
import type { Lineup, Match, MatchEvent, StandingRow, StandingsTable } from "@/domain/types";
import { checkRevalidation, MAX_TAGS } from "@/lib/revalidacao";

const SECRET = "s".repeat(40);

describe("invalidação da cache (/api/revalidar)", () => {
  it("só aceita o segredo certo e etiquetas com o nosso formato", () => {
    const body = JSON.stringify({ tags: ["jogo:ventania-ac-serra-2026-12-19", "jogos:2026-12-19", "dados", "dados"] });
    expect(checkRevalidation(SECRET, SECRET, body)).toEqual({ ok: true, tags: ["jogo:ventania-ac-serra-2026-12-19", "jogos:2026-12-19", "dados"] });
    expect(checkRevalidation("errado", SECRET, body)).toMatchObject({ ok: false, status: 401 });
    expect(checkRevalidation(null, SECRET, body)).toMatchObject({ ok: false, status: 401 });
    // Sem segredo configurado (ou curto demais) a rota fica fechada.
    expect(checkRevalidation(SECRET, undefined, body)).toMatchObject({ ok: false, status: 503 });
    expect(checkRevalidation("curto", "curto", body)).toMatchObject({ ok: false, status: 503 });
  });

  it("recusa corpo inválido, etiquetas estranhas e pedidos grandes", () => {
    expect(checkRevalidation(SECRET, SECRET, "{")).toMatchObject({ ok: false, status: 400 });
    expect(checkRevalidation(SECRET, SECRET, JSON.stringify({ tags: [] }))).toMatchObject({ ok: false, status: 400 });
    expect(checkRevalidation(SECRET, SECRET, JSON.stringify({ tags: ["Jogo:X"] }))).toMatchObject({ ok: false, status: 400 });
    expect(checkRevalidation(SECRET, SECRET, JSON.stringify({ tags: ["../../etc"] }))).toMatchObject({ ok: false, status: 400 });
    const many = JSON.stringify({ tags: Array.from({ length: MAX_TAGS + 1 }, (_, i) => `jogo:j${i}`) });
    expect(checkRevalidation(SECRET, SECRET, many)).toMatchObject({ ok: false, status: 400 });
    expect(checkRevalidation(SECRET, SECRET, JSON.stringify({ tags: ["x".repeat(40_000)] }))).toMatchObject({ ok: false, status: 413 });
  });
});

const team = (id: string) => ({ id, slug: id, name: id, shortName: id, tla: null, colors: null });

function match(id: string, home: string, away: string, score: [number, number] | null, winner: Match["winner"] = null): Match {
  return {
    id,
    home: team(home),
    away: team(away),
    score: score ? { home: score[0], away: score[1] } : null,
    winner,
  } as Match;
}

describe("forma a partir dos jogos", () => {
  it("usa o vencedor da fonte (penáltis incluídos) e, sem ele, o resultado", () => {
    expect(resultFor("a", match("1", "a", "b", [2, 1]))).toBe("V");
    expect(resultFor("b", match("1", "a", "b", [2, 1]))).toBe("D");
    expect(resultFor("a", match("1", "a", "b", [1, 1]))).toBe("E");
    // Empate no tempo regulamentar, ganho nos penáltis pelo visitante.
    expect(resultFor("b", match("1", "a", "b", [1, 1], "away"))).toBe("V");
    expect(resultFor("c", match("1", "a", "b", [1, 1]))).toBeNull();
    expect(resultFor("a", match("1", "a", "b", null))).toBeNull();
  });

  it("no máximo cinco, pela ordem recebida (mais recente primeiro)", () => {
    const list = Array.from({ length: 7 }, (_, i) => match(String(i), "a", "b", [i % 3, 1]));
    const form = teamForm("a", list);
    expect(form.results).toEqual(["D", "E", "V", "D", "E"]);
    expect(form.matches.map((m) => m.id)).toEqual(["0", "1", "2", "3", "4"]);
  });
});

describe("onzes com golos, cartões e substituições dos eventos", () => {
  const player = (id: string) => ({ id, slug: null, name: id, shortName: null });
  const lp = (id: string) => ({ player: player(id), number: null, position: null, grid: null, captain: false, rating: null, goals: null, yellowCards: null, redCards: null, subbedInAt: null, subbedOutAt: null });
  const lineup: Lineup = { side: "home", status: "confirmado", formation: null, starters: [lp("p1"), lp("p2")], substitutes: [lp("p3")], coach: null, absences: [], provenance: { source: "highlightly", sourceUpdatedAt: null, fetchedAt: "2026-12-19T22:00:00.000Z" } };
  const ev = (type: MatchEvent["type"], p: string, minute: number, extra: Partial<MatchEvent> = {}): MatchEvent => ({
    id: `${type}-${p}-${minute}`,
    type,
    side: "home",
    minute,
    addedTime: null,
    period: "2H",
    player: player(p),
    assist: null,
    playerOut: null,
    detail: null,
    cancelled: false,
    provenance: lineup.provenance,
    ...extra,
  });

  it("preenche só o que os eventos mostram; golos anulados não contam", () => {
    const events = [ev("goal", "p1", 10), ev("penalty_goal", "p1", 50), ev("goal", "p1", 60, { cancelled: true }), ev("yellow_card", "p2", 30), ev("second_yellow", "p2", 70), ev("substitution", "p3", 65, { playerOut: player("p1") })];
    const [out] = enrichLineups([lineup], events)!;
    const [p1, p2] = out!.starters;
    expect(p1).toMatchObject({ goals: 2, yellowCards: null, redCards: null, subbedOutAt: 65, subbedInAt: null });
    expect(p2).toMatchObject({ goals: null, yellowCards: 2, redCards: 1 });
    expect(out!.substitutes[0]).toMatchObject({ subbedInAt: 65, goals: null });
  });

  it("sem eventos, os onzes ficam como vieram", () => {
    expect(enrichLineups([lineup], null)).toEqual([lineup]);
    expect(enrichLineups([lineup], [])).toEqual([lineup]);
    expect(enrichLineups(null, [])).toBeNull();
  });
});

describe("nome da área", () => {
  it("códigos do catálogo em nomes em português; nomes passam sem mudar", () => {
    expect(areaName("PT")).toBe("Portugal");
    expect(areaName("ES")).toBe("Espanha");
    expect(areaName("GB-ENG")).toBe("Inglaterra");
    expect(areaName("EU")).toBe("Europa");
    expect(areaName("SAM")).toBe("América do Sul");
    expect(areaName("SA")).toBe("Arábia Saudita");
    expect(areaName("Portugal")).toBe("Portugal");
  });
});

describe("classificação ao vivo em modo real (withPendingMatches)", () => {
  const row = (position: number, id: string, points: number, goalsFor: number, goalsAgainst: number): StandingRow => ({
    position,
    team: { id, slug: id, name: id, shortName: id, tla: null, colors: null },
    played: 10,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
    points,
    form: null,
    pointsAdjustment: 0,
    note: null,
  });
  const base: Omit<StandingsTable, "liveMatches"> = {
    competition: { id: "c", slug: "c", name: "C", shortName: "C", area: "PT", scope: "portugal", coverage: "B" },
    seasonLabel: "2026/27",
    stage: null,
    group: null,
    type: "total",
    rows: [row(1, "a", 20, 15, 5), row(2, "b", 18, 12, 8), row(3, "c", 17, 9, 9)],
    zones: [],
    provisional: false,
    computed: false,
    provenance: { source: "football-data.org", sourceUpdatedAt: null, fetchedAt: "2026-12-20T10:10:00.000Z" },
  };

  it("sem jogos depois da tabela, fica a oficial", () => {
    expect(withPendingMatches(base, [], null)).toEqual({ ...base, liveMatches: 0 });
  });

  it("soma o jogo a decorrer, reordena e diz que é provisória", () => {
    const t = withPendingMatches(base, [{ homeId: "c", awayId: "a", score: { home: 2, away: 0 }, live: true }], null);
    expect(t).toMatchObject({ provisional: true, liveMatches: 1 });
    expect(t.rows.map((r) => [r.position, r.team.id, r.points, r.played])).toEqual([
      [1, "a", 20, 11],
      [2, "c", 20, 11],
      [3, "b", 18, 10],
    ]);
    // A tabela de base não se altera.
    expect(base.rows[2]!.points).toBe(17);
  });

  it("um jogo já terminado que a fonte ainda não contou também a torna provisória, sem jogos ao vivo", () => {
    const t = withPendingMatches(base, [{ homeId: "b", awayId: "c", score: { home: 1, away: 1 }, live: false }], null);
    expect(t).toMatchObject({ provisional: true, liveMatches: 0 });
    expect(t.rows.find((r) => r.team.id === "b")!.drawn).toBe(1);
  });

  it("usa os pontos da época quando a base de dados os tem", () => {
    const t = withPendingMatches(base, [{ homeId: "c", awayId: "b", score: { home: 1, away: 0 }, live: true }], { win: 2, draw: 1, loss: 0 });
    expect(t.rows.find((r) => r.team.id === "c")!.points).toBe(19);
  });
});

