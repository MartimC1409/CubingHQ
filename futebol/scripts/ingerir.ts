import pg from "pg";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import { RestRpcClient, type RpcClient } from "@/ingestion/rpc";
import { runTick, summarize, type TickReport } from "@/ingestion/worker";
import { flag, loadLocalEnv } from "./lib/env";

/**
 * Corre o worker de ingestão fora da Edge Function:
 *   npm run ingerir              uma execução
 *   npm run ingerir -- --ciclo   uma execução por minuto (worker dedicado, alternativa ao pg_cron)
 *
 * Base de dados: DATABASE_URL (Postgres local, desenvolvimento) ou NEXT_PUBLIC_SUPABASE_URL com
 * SUPABASE_SECRET_KEY (projeto Supabase). Chaves dos fornecedores: FOOTBALL_DATA_API_KEY, HIGHLIGHTLY_API_KEY.
 */
loadLocalEnv();
const args = process.argv.slice(2);

function connect(): { rpc: RpcClient; close: () => Promise<void> } {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
    return { rpc: new PgRpcClient(pool), close: () => pool.end() };
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Falta DATABASE_URL, ou NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY, no .env.local.");
    process.exit(1);
  }
  return { rpc: new RestRpcClient({ url, apiKey: key }), close: async () => undefined };
}

function print(report: TickReport) {
  const s = summarize(report);
  const lines = s.tasks.map((t) => `  ${t.status.padEnd(7)} ${t.id} (${t.requests} pedido(s), ${t.changed} alteração(ões))${t.error ? ` — ${t.error}` : ""}`);
  console.log(`[${new Date().toISOString()}] ${report.status}${report.reason ? `: ${report.reason}` : ""} · ${s.changedMatches} jogo(s) mudaram · ${s.durationMs} ms`);
  if (lines.length) console.log(lines.join("\n"));
  if (report.error) console.log(`  erro: ${report.error}`);
}

const { rpc, close } = connect();
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const revalidationSecret = process.env.REVALIDACAO_SEGREDO;
const options = {
  rpc,
  keys: { footballData: process.env.FOOTBALL_DATA_API_KEY ?? null, highlightly: process.env.HIGHLIGHTLY_API_KEY ?? null },
  revalidate: siteUrl && revalidationSecret ? { url: siteUrl, secret: revalidationSecret } : null,
  log: (line: string) => console.log(`  ${line}`),
};
if (!options.keys.footballData && !options.keys.highlightly) {
  console.warn("Sem FOOTBALL_DATA_API_KEY nem HIGHLIGHTLY_API_KEY: só o catálogo e a limpeza correm.");
}

if (flag(args, "ciclo")) {
  let stop = false;
  process.on("SIGINT", () => {
    stop = true;
  });
  while (!stop) {
    const started = Date.now();
    print(await runTick(options));
    const wait = Math.max(1_000, 60_000 - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
  }
} else {
  print(await runTick(options));
}
await close();
