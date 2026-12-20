import { describe, expect, it } from "vitest";
import { BudgetExhaustedError, CircuitOpenError, HttpClient, pickQuotaHeaders, type RequestBudget, type UsageRecord } from "@/providers/http";
import { ProviderError } from "@/providers/types";

function client(responses: (() => Response | Promise<Response>)[], opts: Partial<ConstructorParameters<typeof HttpClient>[0]> = {}) {
  let i = 0;
  const sleeps: number[] = [];
  let clock = 0;
  const records: UsageRecord[] = [];
  const budget: RequestBudget = {
    reserve: async () => true,
    record: async (u) => {
      records.push(u);
    },
  };
  const http = new HttpClient({
    source: "football-data.org",
    baseUrl: "https://api.exemplo.test/v4/",
    headers: { "X-Auth-Token": "k" },
    budget,
    minIntervalMs: 0,
    fetch: async () => {
      const r = responses[Math.min(i, responses.length - 1)] as () => Response;
      i += 1;
      return r();
    },
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    ...opts,
  });
  return { http, sleeps, records, calls: () => i };
}

const json = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => () => new Response(JSON.stringify(body), { status, headers });

describe("cliente HTTP dos fornecedores", () => {
  it("tenta de novo em 429 respeitando Retry-After", async () => {
    const { http, sleeps, calls } = client([json(429, {}, { "retry-after": "7" }), json(200, { ok: true })]);
    const res = await http.get("matches");
    expect(res.json).toEqual({ ok: true });
    expect(calls()).toBe(2);
    expect(sleeps.some((s) => s >= 7000)).toBe(true);
  });

  it("não repete erros 4xx que não são de limite", async () => {
    const { http, calls } = client([json(403, { message: "restricted" })]);
    await expect(http.get("competitions/9/matches")).rejects.toBeInstanceOf(ProviderError);
    expect(calls()).toBe(1);
  });

  it("abre o disjuntor depois de falhas seguidas", async () => {
    const { http } = client([json(500)], { maxRetries: 0, breakerThreshold: 2, breakerCooldownMs: 60_000 });
    await expect(http.get("a")).rejects.toBeInstanceOf(ProviderError);
    await expect(http.get("a")).rejects.toBeInstanceOf(ProviderError);
    await expect(http.get("a")).rejects.toBeInstanceOf(CircuitOpenError);
  });

  it("recusa pedidos sem quota", async () => {
    const { http, calls } = client([json(200)], { budget: { reserve: async () => false, record: async () => {} } });
    await expect(http.get("a", {}, "background")).rejects.toBeInstanceOf(BudgetExhaustedError);
    expect(calls()).toBe(0);
  });

  it("respeita o intervalo mínimo entre pedidos", async () => {
    const { http, sleeps } = client([json(200)], { minIntervalMs: 6500 });
    await http.get("a");
    await http.get("b");
    expect(sleeps).toContain(6500);
  });

  it("guarda só cabeçalhos de quota e nunca a chave", async () => {
    const h = new Headers({ "X-Requests-Available-Minute": "9", "X-RequestCounter-Reset": "41", "Content-Type": "application/json", "X-Auth-Token": "k" });
    expect(pickQuotaHeaders(h)).toEqual({ "x-requests-available-minute": "9", "x-requestcounter-reset": "41" });
    const { http, records } = client([json(200, {}, { "x-requests-available-minute": "9" })]);
    await http.get("matches", { dateFrom: "2026-12-20" });
    expect(records[0]?.path).toBe("matches?dateFrom=2026-12-20");
    expect(JSON.stringify(records)).not.toContain('"k"');
  });
});
