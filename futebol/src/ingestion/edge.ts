import type { FetchLike } from "@/providers/http";
import { RestRpcClient } from "./rpc";
import { runTick, summarize, type TickOptions, type TickReport } from "./worker";

/**
 * Pedido à Edge Function «ingestao» (supabase/functions/ingestao). O pg_cron chama-a a cada
 * minuto com o cabeçalho x-ingestao-segredo; quem não o tiver recebe 401 sem mais detalhes.
 *
 * Responde logo (202) e trabalha em segundo plano (EdgeRuntime.waitUntil), para o pg_net não
 * esperar. Com {"esperar": true} no corpo, espera e devolve o relatório (diagnóstico manual).
 */

export interface EdgeRuntimeLike {
  env(name: string): string | undefined;
  waitUntil(promise: Promise<unknown>): void;
}

export const SECRET_HEADER = "x-ingestao-segredo";
const MIN_SECRET_LENGTH = 32;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

/** Compara segredos sem revelar, pelo tempo de resposta, quantos carateres acertaram. */
export async function safeEqual(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    globalThis.crypto.subtle.digest("SHA-256", enc.encode(given)),
    globalThis.crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/** Chave secreta do projeto: SUPABASE_SECRET_KEYS (JSON, definida pela plataforma) ou SUPABASE_SECRET_KEY. */
export function secretKeyFrom(env: (name: string) => string | undefined): string | null {
  const many = env("SUPABASE_SECRET_KEYS");
  if (many) {
    try {
      const parsed = JSON.parse(many) as Record<string, unknown>;
      const key = typeof parsed.default === "string" ? parsed.default : Object.values(parsed).find((v): v is string => typeof v === "string");
      if (key) return key;
    } catch {
      // formato inesperado: tenta as alternativas
    }
  }
  return env("SUPABASE_SECRET_KEY") ?? env("SUPABASE_SERVICE_ROLE_KEY") ?? null;
}

export function tickOptionsFromEnv(env: (name: string) => string | undefined, fetchImpl?: FetchLike): TickOptions | string {
  const url = env("SUPABASE_URL");
  const key = secretKeyFrom(env);
  if (!url || !key) return "Faltam SUPABASE_URL ou a chave secreta do projeto";
  const siteUrl = env("SITE_URL");
  const revalidationSecret = env("REVALIDACAO_SEGREDO");
  return {
    rpc: new RestRpcClient({ url, apiKey: key, fetch: fetchImpl }),
    keys: { footballData: env("FOOTBALL_DATA_API_KEY") ?? null, highlightly: env("HIGHLIGHTLY_API_KEY") ?? null },
    revalidate: siteUrl && revalidationSecret ? { url: siteUrl, secret: revalidationSecret } : null,
    fetch: fetchImpl,
    log: (line) => console.log(line),
  };
}

export async function handleIngestRequest(
  req: Request,
  runtime: EdgeRuntimeLike,
  deps: { runTick?: (o: TickOptions) => Promise<TickReport>; fetch?: FetchLike } = {},
): Promise<Response> {
  if (req.method !== "POST") return json(405, { erro: "Método não permitido" });
  const expected = runtime.env("INGESTAO_SEGREDO");
  if (!expected || expected.length < MIN_SECRET_LENGTH) return json(500, { erro: "INGESTAO_SEGREDO em falta ou com menos de 32 carateres" });
  if (!(await safeEqual(req.headers.get(SECRET_HEADER) ?? "", expected))) return json(401, { erro: "Não autorizado" });

  const options = tickOptionsFromEnv((n) => runtime.env(n), deps.fetch);
  if (typeof options === "string") return json(500, { erro: options });
  const tick = deps.runTick ?? runTick;

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (body && typeof body === "object" && (body as { esperar?: unknown }).esperar === true) {
    const report = await tick(options);
    return json(200, { status: report.status, reason: report.reason ?? null, ...summarize(report) });
  }
  runtime.waitUntil(
    tick(options)
      .then((report) => console.log(JSON.stringify({ status: report.status, reason: report.reason ?? null, ...summarize(report) })))
      .catch((error: unknown) => console.error(`Execução falhou: ${error instanceof Error ? error.message : String(error)}`)),
  );
  return json(202, { aceite: true });
}
