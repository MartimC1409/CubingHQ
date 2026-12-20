import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { RestRpcClient, type RpcClient } from "@/ingestion/rpc";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import { createAnonPg } from "./postgres";
import { derivedTags, type ReadLife } from "./supabase";

/**
 * Prazos da cache por tipo de leitura (segundos). As etiquetas (etiquetas.ts) invalidam mais cedo,
 * quando o worker grava; estes prazos limitam o atraso se uma invalidação não chegar a esta instância.
 * - ao-vivo: lista do dia e página do jogo (a hora «Atualizado às…» nunca fica mais de 30 s atrás).
 * - paginas: competição, equipa e pesquisa.
 * - catalogo: competições e associações (mudam quase nunca).
 */
const LIFE: Record<ReadLife, { stale: number; revalidate: number; expire: number }> = {
  "ao-vivo": { stale: 15, revalidate: 30, expire: 300 },
  paginas: { stale: 60, revalidate: 300, expire: 3600 },
  catalogo: { stale: 300, revalidate: 3600, expire: 86_400 },
};

let client: Promise<RpcClient> | null = null;

/**
 * Cliente de leitura. Com DATABASE_URL (desenvolvimento e testes): Postgres direto, como «anon».
 * Sem ela: API do Supabase com a chave PUBLICÁVEL (a mesma que o browser pode ver) — a app nunca
 * usa a chave secreta para ler, por isso o RLS protege a leitura como protegeria o browser.
 */
function readerClient(): Promise<RpcClient> {
  client ??= (async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (databaseUrl) return new PgRpcClient(await createAnonPg(databaseUrl));
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !apiKey) throw new Error("Sem base de dados configurada para a leitura.");
    return new RestRpcClient({ url, apiKey, timeoutMs: 8000 });
  })();
  return client;
}

/** Leitura com cache partilhada entre pedidos (o número de leituras não cresce com os utilizadores). */
export async function readWithCache(fn: string, args: Record<string, unknown>, tags: string[], life: ReadLife): Promise<unknown> {
  "use cache";
  cacheLife(LIFE[life]);
  const result = await (await readerClient()).call(fn, args);
  cacheTag(...tags, ...derivedTags(fn, result));
  return result;
}
