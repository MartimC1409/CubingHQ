import type pg from "pg";
import { DatabaseRepository, type Reader } from "@/data/supabase";
import { PgRpcClient } from "@/ingestion/rpc-pg";
import { mapMatch as mapFdMatch, mapStandings as mapFdStandings } from "@/providers/football-data-org/map";
import type { FdMatch } from "@/providers/football-data-org/schemas";
import { fdMatchListSchema, fdStandingsResponseSchema } from "@/providers/football-data-org/schemas";
import { mapEvents, mapLineups, mapMatch as mapHlMatch } from "@/providers/highlightly/map";
import { hlEventListSchema, hlLineupsSchema, hlMatchListSchema } from "@/providers/highlightly/schemas";
import type { IngestMatch } from "@/providers/types";
import { FD_SEASON_MATCHES, FD_STANDINGS, HL_EVENTS_7001, HL_LINEUPS, HL_MATCHES_501, HL_TEAMS } from "../fixtures/fornecedores";
import { actAs, actAsAdmin } from "./ajuda";

/** Semente partilhada pelos testes de leitura: um dia de dados reais em miniatura, pelas funções do worker. */

export const FD = "football-data.org";
export const HL = "highlightly";
export const TZ = "Europe/Lisbon";

export const CATALOG = [
  { slug: "liga-teste", name: "Liga de teste", shortName: "Liga teste", scope: "portugal", type: "league", tier: 1, gender: "m", ageGroup: "senior", minors: false, sortOrder: 10, area: "PT" },
  { slug: "juniores-teste", name: "Juniores de teste", shortName: "Juniores", scope: "portugal", type: "league", tier: null, gender: "m", ageGroup: "sub19", minors: true, sortOrder: 20, area: "PT" },
  { slug: "taca-sem-fonte", name: "Taça sem fonte", shortName: "Taça", scope: "portugal", type: "cup", tier: null, gender: "m", ageGroup: "senior", minors: false, sortOrder: 30, area: "PT" },
];

export function fdMatches(list: unknown[] = FD_SEASON_MATCHES.matches): IngestMatch[] {
  return fdMatchListSchema
    .parse({ matches: list })
    .matches.map((m) => mapFdMatch(m as FdMatch))
    .filter((m): m is IngestMatch => m !== null);
}

export async function call(c: pg.PoolClient, sql: string, params: unknown[]) {
  return (await c.query(sql, params)).rows[0]?.r;
}

/** Um dia de dados reais em miniatura: calendário da fonte primária, secundária, detalhe e classificação. */
export async function seed(c: pg.PoolClient) {
  await actAs(c, "service_role");
  await c.query("select public.upsert_catalog($1::jsonb, '[]'::jsonb)", [JSON.stringify(CATALOG)]);
  await c.query("select public.link_competition('liga-teste', $1, '9001', 'primary')", [FD]);
  await c.query("select public.link_competition('liga-teste', $1, '501', 'secondary', '2026')", [HL]);
  await call(c, "select public.ingest_matches($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [FD, JSON.stringify(fdMatches()), "2026-12-20T10:00:00Z"]);
  const hl = hlMatchListSchema.parse(HL_MATCHES_501).data.map(mapHlMatch).filter((m): m is IngestMatch => m !== null);
  await call(c, "select public.ingest_matches($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [HL, JSON.stringify(hl), "2026-12-20T10:01:00Z"]);
  const detail = {
    events: mapEvents(hlEventListSchema.parse(HL_EVENTS_7001), String(HL_TEAMS.ventania.id), String(HL_TEAMS.serra.id)),
    lineups: mapLineups(hlLineupsSchema.parse(HL_LINEUPS)),
    teamStats: null,
    playerStats: null,
  };
  await call(c, "select public.ingest_match_detail($1, '7001', $2::jsonb, $3::timestamptz) as r", [HL, JSON.stringify(detail), "2026-12-20T10:05:00Z"]);
  const tables = mapFdStandings(fdStandingsResponseSchema.parse(FD_STANDINGS), "9001");
  await call(c, "select public.ingest_standings($1, 'liga-teste', $2::jsonb, $3::timestamptz) as r", [FD, JSON.stringify(tables), "2026-12-20T10:10:00Z"]);
  await actAsAdmin(c);
}

/** Repositório da app a ler pela ligação do teste (já com o papel anon). */
export function repository(c: pg.PoolClient, now: string, calls: string[][] = []): DatabaseRepository {
  const rpc = new PgRpcClient(c);
  const reader: Reader = async (fn, args, tags) => {
    calls.push([fn, ...tags]);
    return rpc.call(fn, args);
  };
  return new DatabaseRepository(reader, now);
}
