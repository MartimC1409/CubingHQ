import "server-only";
import { connection } from "next/server";
import { readServerEnv } from "@/config/env";
import { createRepository } from "./criar";
import { readWithCache } from "./leitura";
import type { Repository } from "./tipos";

/** Repositório para componentes de servidor e rotas: marca o pedido como dinâmico (usa a hora atual). */
export async function getRepository(): Promise<Repository> {
  await connection();
  return createRepository(Date.now(), readServerEnv(), readWithCache);
}

export type * from "./tipos";
