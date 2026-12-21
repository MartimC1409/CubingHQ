import { NextResponse, type NextRequest } from "next/server";
import { getRepository } from "@/data";

/**
 * Pesquisa instantânea (secção 5.11): lê a nossa base de dados ou a memória (demo), nunca o
 * fornecedor. Respostas iguais para todos, por isso podem ficar em cache na CDN.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ q, hits: [] });
  const repo = await getRepository();
  const hits = await repo.search(q);
  return NextResponse.json(
    { q, hits: hits.map(({ type, slug, name, detail, href }) => ({ type, slug, name, detail, href })) },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
}
