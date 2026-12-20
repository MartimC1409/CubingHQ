import { readServerEnv, resolveDataMode, type ServerEnv } from "@/config/env";
import { generateDemo } from "@/demo/gerador";
import { MemoryRepository } from "./memoria";
import type { Repository } from "./tipos";
import { EmptyRepository } from "./vazio";

const DEMO_BUCKET_MS = 15_000;
let demoCache: { bucket: number; repo: MemoryRepository } | null = null;

/**
 * Escolhe o repositório. Sem base de dados configurada (ou com DEMO_MODE=true) a app usa
 * dados de demonstração gerados em memória, que nunca tocam na base de dados real.
 * O conjunto demo é refeito a cada 15 s, para o ao vivo simulado avançar.
 */
export function createRepository(nowMs: number, env: ServerEnv = readServerEnv()): Repository {
  const mode = resolveDataMode(env);
  if (!mode.demo) return new EmptyRepository(new Date(nowMs).toISOString());
  const bucket = Math.floor(nowMs / DEMO_BUCKET_MS);
  if (!demoCache || demoCache.bucket !== bucket) {
    demoCache = { bucket, repo: new MemoryRepository(generateDemo(bucket * DEMO_BUCKET_MS)) };
  }
  return demoCache.repo;
}
