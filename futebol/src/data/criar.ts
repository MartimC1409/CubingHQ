import { readServerEnv, resolveDataMode, type ServerEnv } from "@/config/env";
import { generateDemo } from "@/demo/gerador";
import { MemoryRepository } from "./memoria";
import { DatabaseRepository, type Reader } from "./supabase";
import type { Repository } from "./tipos";
import { EmptyRepository } from "./vazio";

const DEMO_BUCKET_MS = 15_000;
let demoCache: { bucket: number; repo: MemoryRepository } | null = null;

/**
 * Escolhe o repositório. Sem base de dados configurada (ou com DEMO_MODE=true) a app usa
 * dados de demonstração gerados em memória, que nunca tocam na base de dados real.
 * O conjunto demo é refeito a cada 15 s, para o ao vivo simulado avançar.
 * Com base de dados, lê através de `reader` (em produção, com cache: ver leitura.ts);
 * sem leitor (testes), devolve um repositório vazio em vez de inventar dados.
 */
export function createRepository(nowMs: number, env: ServerEnv = readServerEnv(), reader: Reader | null = null): Repository {
  const mode = resolveDataMode(env);
  const now = new Date(nowMs).toISOString();
  if (!mode.demo) return reader ? new DatabaseRepository(reader, now) : new EmptyRepository(now);
  const bucket = Math.floor(nowMs / DEMO_BUCKET_MS);
  if (!demoCache || demoCache.bucket !== bucket) {
    demoCache = { bucket, repo: new MemoryRepository(generateDemo(bucket * DEMO_BUCKET_MS)) };
  }
  return demoCache.repo;
}
