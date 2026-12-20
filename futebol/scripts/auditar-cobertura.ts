/**
 * Auditoria de cobertura (secção 3.2 do enunciado).
 *
 *   npm run auditar                       # usa as chaves de .env.local
 *   npm run auditar -- --reutilizar       # reaproveita as respostas de hoje em .auditoria/ (não gasta quota)
 *   npm run auditar -- --fd=PPL,CL        # limita a football-data.org a estes códigos
 *   npm run auditar -- --max-hl=30        # teto de pedidos à Highlightly (por omissão 40 dos 100 diários)
 *   npm run auditar -- --hl-internacional # inclui Champions e Premier League na Highlightly (~8 pedidos)
 *
 * Escreve docs/COBERTURA.md e docs/cobertura.json. As respostas em bruto ficam em .auditoria/
 * (ignorada pelo Git): os termos dos fornecedores não permitem publicá-las.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { runCoverageAudit, type RawCache } from "../src/ingestion/auditoria";
import { coverageJson, renderCoverageMarkdown } from "../src/ingestion/relatorio-cobertura";
import { dayKey } from "../src/domain/time";
import { flag, loadLocalEnv, option } from "./lib/env";

const root = resolve(import.meta.dirname, "..");
loadLocalEnv(root);
const args = process.argv.slice(2);
const now = new Date();
const today = dayKey(now, "Europe/Lisbon");
const rawDir = join(root, ".auditoria", today);
const reuse = flag(args, "reutilizar");

const fileFor = (source: string, key: string) => join(rawDir, source, `${encodeURIComponent(key).slice(0, 180)}.json`);

const cache: RawCache = {
  async get(source, key) {
    if (!reuse) return undefined;
    const file = fileFor(source, key);
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  },
  async put(source, key, json) {
    const file = fileFor(source, key);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(json, null, 2));
  },
};

const footballDataKey = process.env.FOOTBALL_DATA_API_KEY?.trim() || undefined;
const highlightlyKey = process.env.HIGHLIGHTLY_API_KEY?.trim() || undefined;
const jsonPath = join(root, "docs", "cobertura.json");
const mdPath = join(root, "docs", "COBERTURA.md");

if (!footballDataKey && !highlightlyKey && existsSync(jsonPath) && !flag(args, "forcar")) {
  const previous = JSON.parse(readFileSync(jsonPath, "utf8")) as { mode?: string };
  if (previous.mode === "real") {
    console.error("Sem chaves de API e já existe uma auditoria real em docs/cobertura.json. Nada foi alterado (usa --forcar para substituir).");
    process.exit(1);
  }
}

const maxFd = Number(option(args, "max-fd") ?? 60);
const maxHl = Number(option(args, "max-hl") ?? 40);
if (maxHl > 80) {
  console.error("Teto da Highlightly acima de 80: deixaria o dia sem quota para os jogos. Usa um valor mais baixo.");
  process.exit(1);
}

console.log(`Auditoria de cobertura — ${today}`);
console.log(`football-data.org: ${footballDataKey ? `chave encontrada (teto ${maxFd} pedidos)` : "sem chave"}`);
console.log(`Highlightly: ${highlightlyKey ? `chave encontrada (teto ${maxHl} pedidos)` : "sem chave"}`);

const report = await runCoverageAudit({
  now,
  footballDataKey,
  highlightlyKey,
  maxRequests: { "football-data.org": maxFd, highlightly: maxHl },
  fdCodes: option(args, "fd")?.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
  hlInternational: flag(args, "hl-internacional"),
  cache,
  log: (m) => console.log(m),
});

mkdirSync(dirname(mdPath), { recursive: true });
writeFileSync(mdPath, renderCoverageMarkdown(report));
writeFileSync(jsonPath, `${JSON.stringify(coverageJson(report), null, 2)}\n`);

for (const p of report.providers) console.log(`${p.source}: ${p.status} — ${p.requests} pedidos (${p.cached} da cache). ${p.note}`);
const measured = report.competitions.filter((c) => c.level);
console.log(`${measured.length} competições com nível medido. Relatório: docs/COBERTURA.md`);
