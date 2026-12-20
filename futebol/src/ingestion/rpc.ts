import type { FetchLike } from "@/providers/http";

/**
 * Chamada a funções SQL (RPC). O worker escreve na base de dados só através das funções de
 * ingestão (supabase/migrations/20261221000001_ingestao.sql), nunca com SQL solto.
 *
 * - RestRpcClient: pela API REST do Supabase (PostgREST), usada na Edge Function e na produção.
 * - PgRpcClient (rpc-pg.ts): por ligação direta ao Postgres, usada nos testes e no desenvolvimento local.
 */
export interface RpcClient {
  call<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
}

export class RpcError extends Error {
  constructor(
    message: string,
    readonly fn: string,
    readonly status: number | null,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

const NAME = /^[a-z_][a-z0-9_]*$/;

export function assertRpcName(name: string): void {
  if (!NAME.test(name)) throw new RpcError(`Nome inválido: ${name}`, name, null);
}

export interface RestRpcOptions {
  /** URL do projeto (ex.: https://<ref>.supabase.co). */
  url: string;
  /**
   * Chave da API. Worker: a secreta (sb_secret_…, ou a service_role antiga em JWT), só no servidor.
   * Leitura da app: a publicável (sb_publishable_…, ou a anon antiga), que só lê o que o RLS deixa.
   */
  apiKey: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

/**
 * Cliente REST mínimo, sem supabase-js (o worker fica pequeno e sem dependências).
 * As chaves novas (sb_…) vão só no cabeçalho «apikey» (documentação do Supabase, 20/12/2026:
 * enviadas como Bearer dão «Invalid JWT»); as antigas, em JWT, também vão como Bearer.
 */
export class RestRpcClient implements RpcClient {
  private readonly base: string;
  private readonly fetchImpl: FetchLike;

  constructor(private readonly options: RestRpcOptions) {
    this.base = options.url.replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { apikey: this.options.apiKey, "Content-Type": "application/json", Accept: "application/json" };
    if (!this.options.apiKey.startsWith("sb_")) h.Authorization = `Bearer ${this.options.apiKey}`;
    return h;
  }

  async call<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    assertRpcName(fn);
    for (const key of Object.keys(args)) assertRpcName(key);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 20_000);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(args),
        signal: controller.signal,
      });
    } catch (error) {
      throw new RpcError(`Falha de rede ao chamar ${fn}: ${error instanceof Error ? error.message : String(error)}`, fn, null);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    if (!res.ok) {
      let message = text.slice(0, 300);
      let code: string | null = null;
      try {
        const body = JSON.parse(text) as { message?: string; code?: string };
        message = body.message ?? message;
        code = body.code ?? null;
      } catch {
        // corpo sem JSON
      }
      throw new RpcError(`${fn} respondeu ${res.status}: ${message}`, fn, res.status, code);
    }
    return (text ? JSON.parse(text) : null) as T;
  }
}
