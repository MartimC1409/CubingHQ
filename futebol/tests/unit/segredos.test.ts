import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLIC_ENV_ALLOWLIST, readServerEnv, resolveDataMode } from "@/config/env";

const root = resolve(import.meta.dirname, "../..");

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", ".auditoria", "test-results", "playwright-report", ".pg-teste"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx|js|mjs|sql|json|md|example)$/.test(name) && !name.endsWith("package-lock.json")) out.push(p);
  }
  return out;
}

describe("segredos (regras 5 e secção 13)", () => {
  const all = files(root);

  it("só as variáveis públicas autorizadas usam o prefixo NEXT_PUBLIC_", () => {
    const allowed = new Set<string>(PUBLIC_ENV_ALLOWLIST);
    const found = new Set<string>();
    for (const f of all) for (const m of readFileSync(f, "utf8").matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) found.add(m[0]);
    expect([...found].filter((v) => !allowed.has(v))).toEqual([]);
  });

  it("nenhuma chave escrita no código, nos testes ou nos documentos", () => {
    const suspicious: string[] = [];
    // O valor tem de estar na mesma linha que o nome ([ \t], não \s): «NOME=» vazio seguido de outra linha não é uma chave.
    const patterns = [/sb_secret_[A-Za-z0-9_-]{10,}/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./, /(FOOTBALL_DATA_API_KEY|HIGHLIGHTLY_API_KEY|SUPABASE_SECRET_KEY|INGESTAO_SEGREDO|REVALIDACAO_SEGREDO)[ \t]*=[ \t]*\S{8,}/];
    for (const f of all) {
      const text = readFileSync(f, "utf8");
      for (const p of patterns) if (p.test(text)) suspicious.push(`${relative(root, f)} ~ ${p.source.slice(0, 20)}`);
    }
    expect(suspicious).toEqual([]);
  });

  it("o .env.example não traz valores de segredos", () => {
    const example = readFileSync(join(root, ".env.example"), "utf8");
    for (const line of example.split("\n")) {
      if (line.startsWith("#") || !line.includes("=")) continue;
      const [name, value] = line.split("=", 2) as [string, string];
      if (name === "NEXT_PUBLIC_SITE_URL") continue;
      expect(value.trim(), name).toBe("");
    }
  });
});

describe("modo de dados", () => {
  it("sem Supabase arranca em demonstração; DEMO_MODE=true força demonstração", () => {
    expect(resolveDataMode(readServerEnv({})).demo).toBe(true);
    const real = readServerEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk" });
    expect(resolveDataMode(real)).toEqual({ demo: false, reason: "dados-reais" });
    expect(resolveDataMode({ ...real, DEMO_MODE: "true" }).demo).toBe(true);
  });
});
