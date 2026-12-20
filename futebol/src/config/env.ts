import { z } from "zod";

/**
 * Leitura e validação das variáveis de ambiente do SERVIDOR.
 *
 * Regra 5: as chaves ficam no servidor. Nenhuma chave secreta pode usar o prefixo
 * NEXT_PUBLIC_ (essas são copiadas para o JavaScript do browser). As únicas variáveis
 * públicas permitidas estão em PUBLIC_ENV_ALLOWLIST e são públicas por natureza.
 */
export const PUBLIC_ENV_ALLOWLIST = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
] as const;

const optionalSecret = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const serverEnvSchema = z.object({
  DEMO_MODE: z
    .enum(["true", "false", ""])
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  FOOTBALL_DATA_API_KEY: optionalSecret,
  HIGHLIGHTLY_API_KEY: optionalSecret,
  NEXT_PUBLIC_SUPABASE_URL: optionalSecret,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalSecret,
  SUPABASE_SECRET_KEY: optionalSecret,
  INGESTAO_SEGREDO: optionalSecret,
  REVALIDACAO_SEGREDO: optionalSecret,
  NEXT_PUBLIC_SITE_URL: optionalSecret,
  /** Ligação direta ao Postgres (desenvolvimento e testes). A app lê com o papel «anon», como o browser. */
  DATABASE_URL: optionalSecret,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function readServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  return serverEnvSchema.parse({
    DEMO_MODE: source.DEMO_MODE,
    FOOTBALL_DATA_API_KEY: source.FOOTBALL_DATA_API_KEY,
    HIGHLIGHTLY_API_KEY: source.HIGHLIGHTLY_API_KEY,
    NEXT_PUBLIC_SUPABASE_URL: source.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: source.SUPABASE_SECRET_KEY,
    INGESTAO_SEGREDO: source.INGESTAO_SEGREDO,
    REVALIDACAO_SEGREDO: source.REVALIDACAO_SEGREDO,
    NEXT_PUBLIC_SITE_URL: source.NEXT_PUBLIC_SITE_URL,
    DATABASE_URL: source.DATABASE_URL,
  });
}

export interface DataMode {
  /** true quando a app mostra dados inventados (com a faixa «Dados de demonstração»). */
  demo: boolean;
  /** Porque é que a app está (ou não) em modo demo, para mostrar em /perfil e nos registos. */
  reason: "forcado" | "sem-base-de-dados" | "dados-reais";
}

/**
 * Decide se a app usa dados reais ou de demonstração.
 * Sem base de dados configurada não há dados reais para mostrar, por isso a app arranca em demo.
 * Os dados demo vivem só em memória e nunca são escritos na base de dados (regra 2).
 */
export function resolveDataMode(env: ServerEnv): DataMode {
  if (env.DEMO_MODE === "true") return { demo: true, reason: "forcado" };
  if (env.DATABASE_URL) return { demo: false, reason: "dados-reais" };
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return { demo: true, reason: "sem-base-de-dados" };
  }
  return { demo: false, reason: "dados-reais" };
}
