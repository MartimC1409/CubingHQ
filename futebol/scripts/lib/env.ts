import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Carrega .env.local (e .env) para os scripts de linha de comandos.
 * O Next.js faz isto sozinho; o tsx não. Variáveis já definidas no ambiente têm prioridade.
 */
export function loadLocalEnv(root = process.cwd()): void {
  for (const name of [".env.local", ".env"]) {
    const file = resolve(root, name);
    if (existsSync(file)) process.loadEnvFile(file);
  }
}

export function flag(args: readonly string[], name: string): boolean {
  return args.includes(`--${name}`);
}

export function option(args: readonly string[], name: string): string | undefined {
  const prefix = `--${name}=`;
  return args.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}
