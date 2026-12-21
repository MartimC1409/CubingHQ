import { z } from "zod";
import { ASSOCIATIONS, COMPETITION_CATALOG, defaultCompetitionOrder, type CompetitionCatalogEntry } from "@/config/competicoes";
import type { SourceId } from "@/domain/types";
import type { RequestPriority, UsageRecord } from "@/providers/http";
import type { IngestMatch, IngestMatchDetail, IngestStandings } from "@/providers/types";
import type { UsageStore } from "./orcamento";
import type { RpcClient } from "./rpc";

/**
 * Acesso do worker à base de dados: só funções SQL de ingestão, com o resultado validado.
 * Se uma migração mudar a forma do que devolve, o worker falha aqui, com uma mensagem clara.
 */

const sourceObservation = z.object({
  source: z.string(),
  externalId: z.string(),
  status: z.string(),
  fetchedAt: z.string(),
  statusChangedAt: z.string().nullable(),
  homeScore: z.number().nullable(),
  awayScore: z.number().nullable(),
  detailFetchedAt: z.string().nullable(),
  detailGoals: z.number().nullable(),
  detailFinal: z.boolean(),
  lineupsFetchedAt: z.string().nullable(),
  lineupsConfirmed: z.boolean(),
});

const contextMatch = z.object({
  id: z.string(),
  slug: z.string(),
  competitionSlug: z.string(),
  kickoff: z.string().nullable(),
  status: z.string(),
  homeScore: z.number().nullable(),
  awayScore: z.number().nullable(),
  fetchedAt: z.string().nullable(),
  statusChangedAt: z.string().nullable(),
  sources: z
    .array(sourceObservation)
    .nullable()
    .transform((v) => v ?? []),
});

const contextCompetition = z.object({
  slug: z.string(),
  type: z.string(),
  minors: z.boolean(),
  currentSeason: z.string().nullable(),
  sources: z
    .array(z.object({ source: z.string(), role: z.enum(["primary", "secondary"]), externalId: z.string(), seasonParam: z.string().nullable() }))
    .nullable()
    .transform((v) => v ?? []),
});

export const ingestContextSchema = z.object({
  now: z.string(),
  competitions: z.array(contextCompetition),
  matches: z.array(contextMatch),
  lastRuns: z.record(z.string(), z.string()),
  lastErrors: z.record(z.string(), z.string()),
  quota: z.record(z.string(), z.number()),
});

export type IngestContext = z.infer<typeof ingestContextSchema>;
export type ContextMatch = z.infer<typeof contextMatch>;
export type ContextCompetition = z.infer<typeof contextCompetition>;
export type SourceObservation = z.infer<typeof sourceObservation>;

export const changedMatchSchema = z.object({
  id: z.string(),
  slug: z.string(),
  kickoff: z.string().nullable(),
  status: z.string(),
  homeScore: z.number().nullable(),
  awayScore: z.number().nullable(),
  version: z.number(),
  homeTeam: z.string().nullable(),
  awayTeam: z.string().nullable(),
});
export type ChangedMatch = z.infer<typeof changedMatchSchema>;

export const ingestMatchesResultSchema = z.object({
  seen: z.number(),
  created: z.number(),
  changed: z.array(changedMatchSchema),
  unlinked: z.array(z.object({ externalId: z.string() }).passthrough()),
  errors: z.array(z.object({ externalId: z.string().nullable(), error: z.string() })),
});
export type IngestMatchesResult = z.infer<typeof ingestMatchesResultSchema>;

const detailResultSchema = z.union([
  z.object({ skipped: z.string() }),
  z.object({ matchId: z.string(), events: z.number(), cancelled: z.number(), corrected: z.number(), lineups: z.number() }),
]);
export type IngestDetailResult = z.infer<typeof detailResultSchema>;

const statsResultSchema = z.union([z.object({ skipped: z.string() }), z.object({ matchId: z.string(), teams: z.number(), players: z.number() })]);
export type IngestStatsResult = z.infer<typeof statsResultSchema>;

const standingsResultSchema = z.union([z.object({ skipped: z.string() }), z.object({ tables: z.number(), rows: z.number() })]);

/** Catálogo (config/competicoes.ts) na forma que upsert_catalog espera, com a ordem por omissão. */
export function catalogPayload(catalog: readonly CompetitionCatalogEntry[] = COMPETITION_CATALOG) {
  const order = defaultCompetitionOrder(catalog.map((c) => c.slug));
  const competitions = catalog.map((c) => ({
    slug: c.slug,
    name: c.name,
    shortName: c.shortName,
    scope: c.scope,
    type: c.type,
    tier: c.tier,
    gender: c.gender,
    ageGroup: c.ageGroup,
    minors: c.minors,
    area: c.area,
    sortOrder: (order.indexOf(c.slug) + 1) * 10,
  }));
  const associations = ASSOCIATIONS.map((a) => ({ slug: a.slug, name: a.name, shortName: a.shortName, region: a.region }));
  return { competitions, associations };
}

export class IngestionStore {
  constructor(readonly rpc: RpcClient) {}

  acquireLock(key: string, holder: string, ttlSeconds: number): Promise<boolean> {
    return this.rpc.call<boolean>("acquire_job_lock", { p_key: key, p_holder: holder, p_ttl_seconds: ttlSeconds });
  }

  async releaseLock(key: string, holder: string): Promise<void> {
    await this.rpc.call("release_job_lock", { p_key: key, p_holder: holder });
  }

  async context(now: Date): Promise<IngestContext> {
    const raw = await this.rpc.call("ingest_context", { p_now: now.toISOString() });
    return ingestContextSchema.parse(raw);
  }

  upsertCatalog(payload = catalogPayload()): Promise<number> {
    return this.rpc.call<number>("upsert_catalog", { p_competitions: payload.competitions, p_associations: payload.associations });
  }

  async linkCompetition(slug: string, source: SourceId, externalId: string, role: "primary" | "secondary", seasonParam: string | null = null): Promise<void> {
    await this.rpc.call("link_competition", { p_slug: slug, p_source: source, p_external_id: externalId, p_role: role, p_season_param: seasonParam });
  }

  async setCurrentSeason(slug: string, label: string, start: string | null, end: string | null): Promise<void> {
    await this.rpc.call("set_current_season", { p_slug: slug, p_label: label, p_start: start, p_end: end });
  }

  async ingestMatches(source: SourceId, competitionSlug: string, matches: readonly IngestMatch[], fetchedAt: Date): Promise<IngestMatchesResult> {
    const raw = await this.rpc.call("ingest_matches", {
      p_source: source,
      p_competition_slug: competitionSlug,
      p_matches: matches,
      p_fetched_at: fetchedAt.toISOString(),
    });
    return ingestMatchesResultSchema.parse(raw);
  }

  async ingestDetail(source: SourceId, externalMatchId: string, detail: IngestMatchDetail | Partial<IngestMatchDetail>, fetchedAt: Date): Promise<IngestDetailResult> {
    const raw = await this.rpc.call("ingest_match_detail", {
      p_source: source,
      p_external_match_id: externalMatchId,
      p_detail: detail,
      p_fetched_at: fetchedAt.toISOString(),
    });
    return detailResultSchema.parse(raw);
  }

  /**
   * Estatísticas de equipa e de jogador de um jogo, quando o adaptador as dá (null = não pedidas ou
   * a fonte não as tem: nada se apaga). Gravadas à parte do resto do detalhe.
   */
  async ingestStats(source: SourceId, externalMatchId: string, detail: Pick<IngestMatchDetail, "teamStats" | "playerStats">, fetchedAt: Date): Promise<IngestStatsResult | null> {
    if (!detail.teamStats && !detail.playerStats) return null;
    const raw = await this.rpc.call("ingest_match_stats", {
      p_source: source,
      p_external_match_id: externalMatchId,
      p_detail: { teamStats: detail.teamStats, playerStats: detail.playerStats },
      p_fetched_at: fetchedAt.toISOString(),
    });
    return statsResultSchema.parse(raw);
  }

  async ingestStandings(source: SourceId, competitionSlug: string, tables: readonly IngestStandings[], fetchedAt: Date) {
    const raw = await this.rpc.call("ingest_standings", {
      p_source: source,
      p_competition_slug: competitionSlug,
      p_tables: tables,
      p_fetched_at: fetchedAt.toISOString(),
    });
    return standingsResultSchema.parse(raw);
  }

  jobStart(kind: string, at: Date = new Date()): Promise<string> {
    return this.rpc.call<string>("job_start", { p_kind: kind, p_at: at.toISOString() });
  }

  async jobFinish(id: string, status: "ok" | "error" | "skipped", details: unknown = null, error: string | null = null, at: Date = new Date()): Promise<void> {
    await this.rpc.call("job_finish", { p_id: id, p_status: status, p_details: details, p_error: error, p_at: at.toISOString() });
  }

  async recordUsage(items: readonly UsageRecord[]): Promise<void> {
    if (items.length) await this.rpc.call("record_api_usage", { p_items: items });
  }

  reserveQuota(source: SourceId, day: string, limit: number, floor: number): Promise<boolean> {
    return this.rpc.call<boolean>("reserve_api_quota", { p_source: source, p_day: day, p_limit: limit, p_floor: floor });
  }

  async prune(keepDays = 30): Promise<void> {
    await this.rpc.call("prune_operations", { p_keep_days: keepDays });
  }
}

/** Maior inteiro de 32 bits: o limite de quem não tem limite diário (a coluna SQL é int). */
const SQL_INT_MAX = 2_147_483_647;

/**
 * Contagem de pedidos na base de dados (reserve_api_quota é atómica: duas execuções em paralelo
 * não ultrapassam a quota). Os registos de uso juntam-se e gravam-se de uma vez no fim da execução.
 */
export class RpcUsageStore implements UsageStore {
  readonly pending: UsageRecord[] = [];
  private readonly used = new Map<string, number>();

  constructor(
    private readonly store: IngestionStore,
    initial: Record<string, number> = {},
    initialDay: string | null = null,
  ) {
    if (initialDay) for (const [source, n] of Object.entries(initial)) this.used.set(`${source}|${initialDay}`, n);
  }

  async countToday(source: SourceId, day: string): Promise<number> {
    return this.used.get(`${source}|${day}`) ?? 0;
  }

  async reserve(source: SourceId, day: string, _priority: RequestPriority, limit: number, floor: number): Promise<boolean> {
    const ok = await this.store.reserveQuota(source, day, Math.min(limit, SQL_INT_MAX), floor);
    if (ok) this.used.set(`${source}|${day}`, (this.used.get(`${source}|${day}`) ?? 0) + 1);
    return ok;
  }

  async record(usage: UsageRecord): Promise<void> {
    this.pending.push(usage);
  }

  async flush(): Promise<void> {
    const items = this.pending.splice(0);
    await this.store.recordUsage(items);
  }
}
