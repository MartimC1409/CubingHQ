// Edge Function «ingestao» (Deno, Supabase). Chamada a cada minuto pelo pg_cron (supabase/sql/agendamento.sql).
// O código está em src/ingestion (TypeScript partilhado com a app e os testes) e é empacotado em
// worker.bundle.js com `npm run build:worker` antes de cada `supabase functions deploy ingestao`.
// Segredos da função (Edge Function Secrets): INGESTAO_SEGREDO, FOOTBALL_DATA_API_KEY, HIGHLIGHTLY_API_KEY,
// SITE_URL e REVALIDACAO_SEGREDO. SUPABASE_URL e SUPABASE_SECRET_KEYS são definidos pela plataforma.
import { handleIngestRequest } from "./worker.bundle.js";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

Deno.serve((req: Request) =>
  handleIngestRequest(req, {
    env: (name: string) => Deno.env.get(name),
    waitUntil: (promise: Promise<unknown>) => EdgeRuntime.waitUntil(promise),
  }),
);
