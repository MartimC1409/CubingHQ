import { describe, expect, it, vi } from "vitest";
import { handleIngestRequest, safeEqual, secretKeyFrom, SECRET_HEADER } from "@/ingestion/edge";
import { RestRpcClient, RpcError } from "@/ingestion/rpc";
import type { TickOptions, TickReport } from "@/ingestion/worker";

const SECRET = "a".repeat(40);
const ENV: Record<string, string> = {
  INGESTAO_SEGREDO: SECRET,
  SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_teste" }),
};

const REPORT: TickReport = { status: "ok", startedAt: "2026-12-20T10:00:00.000Z", durationMs: 5, tasks: [], changedMatches: 0, revalidated: [] };

function runtime(env: Record<string, string> = ENV) {
  const pending: Promise<unknown>[] = [];
  return { env: (n: string) => env[n], waitUntil: (p: Promise<unknown>) => void pending.push(p), pending };
}

const post = (headers: Record<string, string> = {}, body: unknown = undefined) =>
  new Request("https://exemplo.supabase.co/functions/v1/ingestao", { method: "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) });

describe("Edge Function de ingestão: entrada", () => {
  it("sem o segredo certo responde 401 e não corre nada", async () => {
    const tick = vi.fn(async () => REPORT);
    const attempts: Record<string, string>[] = [{}, { [SECRET_HEADER]: "errado" }, { [SECRET_HEADER]: SECRET.slice(0, -1) }];
    for (const headers of attempts) {
      const res = await handleIngestRequest(post(headers), runtime(), { runTick: tick });
      expect(res.status).toBe(401);
    }
    expect(tick).not.toHaveBeenCalled();
  });

  it("só aceita POST", async () => {
    const res = await handleIngestRequest(new Request("https://x/functions/v1/ingestao"), runtime());
    expect(res.status).toBe(405);
  });

  it("recusa arrancar com um segredo curto ou em falta", async () => {
    const res = await handleIngestRequest(post({ [SECRET_HEADER]: "curto" }), runtime({ ...ENV, INGESTAO_SEGREDO: "curto" }));
    expect(res.status).toBe(500);
  });

  it("com o segredo certo responde 202 logo e trabalha em segundo plano", async () => {
    const tick = vi.fn(async (_options: TickOptions) => REPORT);
    const rt = runtime();
    const res = await handleIngestRequest(post({ [SECRET_HEADER]: SECRET }), rt, { runTick: tick });
    expect(res.status).toBe(202);
    expect(rt.pending).toHaveLength(1);
    await Promise.all(rt.pending);
    expect(tick).toHaveBeenCalledOnce();
    const options = tick.mock.calls[0]![0];
    expect(options.keys).toEqual({ footballData: null, highlightly: null });
    expect(options.revalidate).toBeNull();
  });

  it("com {\"esperar\": true} espera e devolve o resumo", async () => {
    const res = await handleIngestRequest(post({ [SECRET_HEADER]: SECRET, "Content-Type": "application/json" }, { esperar: true }), runtime(), { runTick: async () => REPORT });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", changedMatches: 0, tasks: [] });
  });

  it("lê a chave secreta do formato da plataforma, com alternativas", () => {
    expect(secretKeyFrom((n) => ENV[n])).toBe("sb_secret_teste");
    expect(secretKeyFrom((n) => ({ SUPABASE_SECRET_KEYS: JSON.stringify({ outra: "sb_secret_2" }) })[n])).toBe("sb_secret_2");
    expect(secretKeyFrom((n) => ({ SUPABASE_SECRET_KEY: "sb_secret_3" })[n as "SUPABASE_SECRET_KEY"])).toBe("sb_secret_3");
    expect(secretKeyFrom(() => undefined)).toBeNull();
  });

  it("compara segredos de forma segura", async () => {
    expect(await safeEqual(SECRET, SECRET)).toBe(true);
    expect(await safeEqual("", SECRET)).toBe(false);
    expect(await safeEqual(`${SECRET}x`, SECRET)).toBe(false);
  });
});

describe("cliente RPC pela API REST", () => {
  it("chaves novas vão só no cabeçalho apikey; as antigas (JWT) também como Bearer", async () => {
    const seen: { url: string; headers: Record<string, string>; body: string }[] = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      seen.push({ url, headers: init!.headers as Record<string, string>, body: String(init!.body) });
      return new Response("true", { status: 200 });
    };
    expect(await new RestRpcClient({ url: "https://p.supabase.co/", apiKey: "sb_secret_x", fetch: fetchImpl }).call("acquire_job_lock", { p_key: "k" })).toBe(true);
    await new RestRpcClient({ url: "https://p.supabase.co", apiKey: "eyJhbGciOi.jwt.antigo", fetch: fetchImpl }).call("release_job_lock", {});
    expect(seen[0]).toMatchObject({ url: "https://p.supabase.co/rest/v1/rpc/acquire_job_lock", body: '{"p_key":"k"}' });
    expect(seen[0]!.headers.apikey).toBe("sb_secret_x");
    expect(seen[0]!.headers.Authorization).toBeUndefined();
    expect(seen[1]!.headers.Authorization).toBe("Bearer eyJhbGciOi.jwt.antigo");
  });

  it("erros do PostgREST chegam com a mensagem e o código; nomes inválidos nem saem", async () => {
    const fetchImpl = async () => new Response(JSON.stringify({ code: "42501", message: "permission denied for function ingest_matches" }), { status: 403 });
    const client = new RestRpcClient({ url: "https://p.supabase.co", apiKey: "sb_secret_x", fetch: fetchImpl });
    await expect(client.call("ingest_matches", {})).rejects.toMatchObject({ status: 403, code: "42501" });
    await expect(client.call("x; drop table", {})).rejects.toBeInstanceOf(RpcError);
  });

  it("uma função sem retorno (corpo vazio) devolve null", async () => {
    const client = new RestRpcClient({ url: "https://p.supabase.co", apiKey: "sb_secret_x", fetch: async () => new Response(null, { status: 204 }) });
    expect(await client.call("release_job_lock", {})).toBeNull();
  });
});
