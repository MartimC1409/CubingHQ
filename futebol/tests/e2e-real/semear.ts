/**
 * Ensaio com dados reais (ver scripts/ensaio-real.sh): o WORKER verdadeiro grava numa base de dados
 * descartável, com os fornecedores simulados pelo «mundo» de teste. Nada aqui é inventado na app:
 * a app só lê o que o worker gravou, pelo mesmo caminho que em produção.
 *
 *   tsx tests/e2e-real/semear.ts ao-vivo   → de 18:00 a 20:45 de 19/12/2026 (jogo a decorrer, 1-0)
 *   tsx tests/e2e-real/semear.ts fim       → 22:35 (jogo terminado, 2-1, classificação atualizada)
 *
 * Variáveis: DATABASE_URL (só localhost: recusa qualquer outra base de dados),
 * APP_URL e REVALIDACAO_SEGREDO (opcionais: invalidação da cache da app depois de gravar).
 */
import pg from "pg";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import { runTick, summarize } from "@/ingestion/worker";
import { FD_SEASON_MATCHES, FD_TEAMS, HL_EVENTS_7001, fdMatch } from "../fixtures/fornecedores";
import { at, KICKOFF, router, world } from "../fixtures/mundo";

const phase = process.argv[2];
const databaseUrl = process.env.DATABASE_URL ?? "";
const host = (() => {
  try {
    return new URL(databaseUrl).hostname;
  } catch {
    return "";
  }
})();
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error("Recusado: o ensaio só escreve numa base de dados local (DATABASE_URL em 127.0.0.1 ou localhost).");
  process.exit(1);
}
if (phase !== "ao-vivo" && phase !== "fim") {
  console.error("Uso: tsx tests/e2e-real/semear.ts ao-vivo|fim");
  process.exit(1);
}

const appUrl = process.env.APP_URL;
const secret = process.env.REVALIDACAO_SEGREDO;
const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const w = world();
const passthrough = appUrl ? [new URL(appUrl).host] : [];

async function tick(now: string) {
  const report = await runTick({
    rpc: new PgRpcClient(pool),
    keys: { footballData: "fd-ensaio", highlightly: "hl-ensaio" },
    revalidate: appUrl && secret ? { url: appUrl, secret } : null,
    fetch: router(w, passthrough),
    sleep: async () => undefined,
    now: () => at(now),
    clock: () => 0,
    holder: "ensaio",
  });
  const tasks = report.tasks.map((t) => `${t.id}=${t.status}`).join(" ");
  console.log(`${now} ${report.status} ${tasks} · invalidadas ${report.revalidated.length}`);
  if (process.env.ENSAIO_DETALHE) console.log(JSON.stringify(summarize(report)));
  if (report.status === "error" || report.tasks.some((t) => t.status === "error")) process.exitCode = 1;
}

try {
  if (phase === "ao-vivo") {
    for (const now of ["2026-12-19T18:00:00Z", "2026-12-19T18:01:00Z", "2026-12-19T18:02:00Z", "2026-12-19T20:05:00Z"]) await tick(now);
    // 20:45 — a decorrer: a football-data.org (com atraso) ainda diz 0-0; a Highlightly já tem o golo dos 12'.
    w.fd1003 = fdMatch(1003, KICKOFF, FD_TEAMS.ventania, FD_TEAMS.serra, "IN_PLAY", { winner: null, duration: "REGULAR", fullTime: { home: 0, away: 0 }, halfTime: { home: null, away: null } });
    w.hl7001 = { ...w.hl7001, state: { description: "First half", clock: 15, score: { current: "1 - 0", penalties: null } } };
    w.hlEvents = HL_EVENTS_7001.slice(0, 1);
    await tick("2026-12-19T20:45:00Z");
  } else {
    w.fd1003 = FD_SEASON_MATCHES.matches.find((m) => m.id === 1003)!;
    w.hl7001 = { ...w.hl7001, state: { description: "Finished", clock: 90, score: { current: "2 - 1", penalties: null } } };
    w.hlEvents = HL_EVENTS_7001;
    await tick("2026-12-19T22:35:00Z");
  }
} finally {
  await pool.end();
}
