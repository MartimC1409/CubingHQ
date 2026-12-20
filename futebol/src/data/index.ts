import "server-only";
import { connection } from "next/server";
import { createRepository } from "./criar";
import type { Repository } from "./tipos";

/** Repositório para componentes de servidor e rotas: marca o pedido como dinâmico (usa a hora atual). */
export async function getRepository(): Promise<Repository> {
  await connection();
  return createRepository(Date.now());
}

export type * from "./tipos";
