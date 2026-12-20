import { NextResponse, type NextRequest } from "next/server";
import { APP } from "@/config/app";
import { getRepository } from "@/data";
import { dayKey, isDayKey } from "@/domain/time";

/**
 * Lista de jogos de um dia, para a atualização da página (polling) quando há jogos ao vivo.
 * Lê sempre da nossa base de dados ou da memória (demo), nunca do fornecedor: o número de
 * pedidos ao fornecedor não depende do número de utilizadores.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tzParam = params.get("fuso") ?? APP.defaultTimeZone;
  const timeZone = APP.timeZones.some((t) => t.id === tzParam) ? tzParam : APP.defaultTimeZone;
  const repo = await getRepository();
  const dia = params.get("dia") ?? "";
  const day = isDayKey(dia) ? dia : dayKey(Date.now(), timeZone);
  const { matches, updatedAt } = await repo.matchesForDay(day, timeZone);
  return NextResponse.json(
    { renderedAt: repo.generatedAt, updatedAt, mode: repo.mode, day, matches },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=15" } },
  );
}
