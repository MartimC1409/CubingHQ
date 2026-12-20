import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { checkRevalidation, REVALIDATION_HEADER } from "@/lib/revalidacao";

/**
 * Invalidação da cache, chamada pelo worker de ingestão depois de gravar (ver src/ingestion/worker.ts).
 * Só aceita pedidos com o segredo partilhado; nunca lê nem escreve dados.
 * `expire: 0`: a leitura seguinte vai à base de dados (um golo não pode esperar por uma segunda visita).
 */
export async function POST(request: NextRequest) {
  const check = checkRevalidation(request.headers.get(REVALIDATION_HEADER), process.env.REVALIDACAO_SEGREDO, await request.text());
  if (!check.ok) {
    return NextResponse.json({ erro: check.error }, { status: check.status, headers: { "Cache-Control": "no-store" } });
  }
  for (const tag of check.tags) revalidateTag(tag, { expire: 0 });
  return NextResponse.json({ invalidadas: check.tags.length }, { headers: { "Cache-Control": "no-store" } });
}
