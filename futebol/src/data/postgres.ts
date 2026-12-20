import "server-only";
import type { PgQueryable } from "@/ingestion/rpc-pg";

/**
 * Ligação direta ao Postgres (DATABASE_URL), para desenvolvimento e testes de ponta a ponta.
 * Cada leitura corre numa transação só de leitura com o papel «anon»: a app vê exatamente o que
 * o browser veria através da API (RLS incluído), mesmo que a ligação use um utilizador com mais poderes.
 * Em produção a app lê pela API do Supabase com a chave publicável (ver leitura.ts).
 */
export async function createAnonPg(connectionString: string): Promise<PgQueryable> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString, max: 4, idleTimeoutMillis: 30_000 });
  return {
    async query(sql: string, values?: unknown[]) {
      const client = await pool.connect();
      try {
        await client.query("begin read only");
        await client.query("set local role anon");
        await client.query("select set_config('request.jwt.claims', '{\"role\":\"anon\"}', true)");
        const result = await client.query(sql, values);
        await client.query("commit");
        return { rows: result.rows as Record<string, unknown>[] };
      } catch (error) {
        await client.query("rollback").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
