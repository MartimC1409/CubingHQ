import { build } from "esbuild";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Empacota o worker (src/ingestion/edge.ts e dependências) num só ficheiro ES para a Edge Function.
 * Recusa o resultado se arrastar módulos do Node, o driver «pg» ou o «server-only» (que não correm no Deno).
 */
const root = resolve(import.meta.dirname, "..");
const outfile = resolve(root, "supabase/functions/ingestao/worker.bundle.js");

await build({
  entryPoints: [resolve(root, "src/ingestion/edge.ts")],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  tsconfig: resolve(root, "tsconfig.json"),
  legalComments: "none",
  // Sem espaços nem sintaxe redundante, mas com os nomes originais (erros legíveis nos registos).
  minifyWhitespace: true,
  minifySyntax: true,
  banner: { js: "// Gerado por scripts/build-worker.ts a partir de src/ingestion. Não editar à mão." },
  logLevel: "warning",
});

const code = readFileSync(outfile, "utf8");
const forbidden = [/from\s+["']node:/, /require\(["']node:/, /from\s+["']pg["']/, /server-only/];
const hit = forbidden.find((re) => re.test(code));
if (hit) {
  console.error(`O pacote do worker contém algo que não corre na Edge Function: ${hit}`);
  process.exit(1);
}
const kb = Math.round(statSync(outfile).size / 1024);
console.log(`Worker empacotado: supabase/functions/ingestao/worker.bundle.js (${kb} KB)`);
