import { assertRpcName, RpcError, type RpcClient } from "./rpc";

/** O mínimo de um Pool ou PoolClient do «pg» de que este cliente precisa. */
export interface PgQueryable {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * Chama as mesmas funções SQL por ligação direta ao Postgres (testes e desenvolvimento local).
 * Só para Node: não entra no pacote da Edge Function nem no browser.
 *
 * Os objetos e listas vão como texto JSON (o «pg» converteria listas em arrays do Postgres),
 * e o Postgres converte-os para o tipo do parâmetro (jsonb, text, timestamptz…).
 */
export class PgRpcClient implements RpcClient {
  constructor(private readonly db: PgQueryable) {}

  async call<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    assertRpcName(fn);
    const names = Object.keys(args);
    names.forEach(assertRpcName);
    const values = names.map((n) => {
      const v = args[n];
      if (v === undefined || v === null) return null;
      if (typeof v === "object" && !(v instanceof Date)) return JSON.stringify(v);
      return v;
    });
    const params = names.map((n, i) => `${n} => $${i + 1}`).join(", ");
    try {
      const { rows } = await this.db.query(`select public.${fn}(${params}) as r`, values);
      return normalize(rows[0]?.r) as T;
    } catch (error) {
      const e = error as { message?: string; code?: string };
      throw new RpcError(`${fn}: ${e.message ?? String(error)}`, fn, null, e.code ?? null);
    }
  }
}

/** Como o PostgREST: datas em texto ISO (o «pg» devolve objetos Date para timestamptz). */
function normalize(value: unknown): unknown {
  return value instanceof Date ? value.toISOString() : value;
}
