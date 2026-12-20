import { describe, expect, it } from "vitest";
import { MemoryUsageStore, PolicyBudget, planDay, remainingFromHeaders, SCENARIOS } from "@/ingestion/orcamento";

describe("orçamento de pedidos com reserva para o ao vivo (secção 8.5)", () => {
  it("as prioridades baixas param primeiro e o ao vivo usa a quota até ao fim", async () => {
    const store = new MemoryUsageStore();
    const budget = new PolicyBudget(store, { highlightly: { dailyLimit: 10, floor: { live: 0, lineups: 2, post_match: 2, fixtures: 5, standings: 5, background: 8, audit: 9 } } }, () => new Date("2026-12-20T12:00:00Z"));
    expect(await budget.reserve("highlightly", "background")).toBe(true); // usados 1, sobram 9 ≥ 8
    expect(await budget.reserve("highlightly", "background")).toBe(true); // sobram 8
    expect(await budget.reserve("highlightly", "background")).toBe(false); // sobrariam 7 < 8
    for (let i = 0; i < 3; i++) expect(await budget.reserve("highlightly", "fixtures")).toBe(true); // sobram 5
    expect(await budget.reserve("highlightly", "fixtures")).toBe(false);
    for (let i = 0; i < 3; i++) expect(await budget.reserve("highlightly", "lineups")).toBe(true); // sobram 2
    expect(await budget.reserve("highlightly", "lineups")).toBe(false);
    expect(await budget.reserve("highlightly", "live")).toBe(true);
    expect(await budget.reserve("highlightly", "live")).toBe(true);
    expect(await budget.reserve("highlightly", "live")).toBe(false);
    expect(await budget.remaining("highlightly")).toBe(0);
  });

  it("um novo dia (UTC) recomeça a contagem", async () => {
    let now = new Date("2026-12-20T23:59:00Z");
    const budget = new PolicyBudget(new MemoryUsageStore(), { highlightly: { dailyLimit: 1, floor: { live: 0, lineups: 0, post_match: 0, fixtures: 0, standings: 0, background: 0, audit: 0 } } }, () => now);
    expect(await budget.reserve("highlightly", "live")).toBe(true);
    expect(await budget.reserve("highlightly", "live")).toBe(false);
    now = new Date("2026-12-21T00:01:00Z");
    expect(await budget.reserve("highlightly", "live")).toBe(true);
  });

  it("o cabeçalho de quota do fornecedor corrige a contagem local", async () => {
    const budget = new PolicyBudget(new MemoryUsageStore(), undefined, () => new Date("2026-12-20T12:00:00Z"));
    await budget.record({ source: "highlightly", path: "matches", status: 200, priority: "live", at: "", durationMs: 1, quotaHeaders: { "x-ratelimit-requests-remaining": "20" } });
    expect(await budget.remaining("highlightly")).toBe(20);
    expect(await budget.reserve("highlightly", "background")).toBe(false);
    expect(await budget.reserve("highlightly", "live")).toBe(true);
    expect(remainingFromHeaders({ "x-requestcounter-reset": "30" })).toBeNull();
  });

  it("a football-data.org não tem limite diário (só por minuto, no cliente HTTP)", async () => {
    const budget = new PolicyBudget(new MemoryUsageStore());
    for (let i = 0; i < 500; i++) expect(await budget.reserve("football-data.org", "background")).toBe(true);
  });
});

describe("conta de pedidos por dia (docs/CUSTOS.md)", () => {
  const [terca, sabado] = SCENARIOS.map((s) => planDay(s));

  it("a football-data.org fica abaixo de 10 pedidos por minuto nos dois cenários", () => {
    expect(terca!.fd.peakPerMinute).toBeLessThanOrEqual(10);
    expect(sabado!.fd.peakPerMinute).toBeLessThanOrEqual(10);
  });

  it("com 100 pedidos por dia, o sábado cheio não cumpre os 90 segundos e a terça cumpre", () => {
    expect(sabado!.hl.meets90s).toBe(false);
    expect(terca!.hl.meets90s).toBe(true);
    expect(sabado!.hl.fixed).toBeLessThan(100);
  });
});
