import { COMPETITION_CATALOG, type CompetitionCatalogEntry } from "@/config/competicoes";
import { INGESTION_CONFIG, type IngestionConfig } from "@/config/ingestao";
import { CACHE_TAGS, TAG_TIME_ZONES } from "@/data/etiquetas";
import { dayKey } from "@/domain/time";
import type { SourceId } from "@/domain/types";
import { FootballDataOrgProvider } from "@/providers/football-data-org/provider";
import { HighlightlyProvider } from "@/providers/highlightly/provider";
import { BudgetExhaustedError, CircuitOpenError, type FetchLike, type RequestBudget, type RequestPriority, type UsageRecord } from "@/providers/http";
import { ProviderError, ProviderShapeError, type IngestMatch } from "@/providers/types";
import { IngestionStore, RpcUsageStore, catalogPayload, type ChangedMatch, type IngestContext } from "./armazem";
import { assignLeagues } from "./ligas";
import { BUDGET_POLICY, PolicyBudget } from "./orcamento";
import { FD, HL, plan, type PlanPhase, type Task } from "./planeamento";
import type { RpcClient } from "./rpc";

/** Estados de jogo terminado (os mesmos de api_finished_status na base de dados). */
const FINISHED_STATUSES = new Set(["finished", "awarded", "walkover"]);

/**
 * Uma execução do worker de ingestão (chamada a cada minuto pelo pg_cron, ou pelo script
 * scripts/ingerir.ts). Fornecedor → validação (Zod, nos adaptadores) → normalização →
 * funções SQL de ingestão → invalidação da cache da app.
 *
 * - Cadeado na base de dados: nunca correm duas execuções ao mesmo tempo.
 * - Tempo limitado: cada execução para antes do minuto seguinte.
 * - Cada tarefa é isolada: uma falha regista-se e não impede as outras.
 */

export interface TickOptions {
  rpc: RpcClient;
  keys: { footballData?: string | null; highlightly?: string | null };
  /** Endereço da app e segredo para invalidar a cache depois de gravar (opcional). */
  revalidate?: { url: string; secret: string } | null;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** Hora dos dados (testes); por omissão, a hora atual. */
  now?: () => Date;
  /** Relógio do limite de tempo (testes); por omissão, Date.now. */
  clock?: () => number;
  holder?: string;
  config?: IngestionConfig;
  catalog?: readonly CompetitionCatalogEntry[];
  log?: (line: string) => void;
}

export interface TaskOutcome {
  id: string;
  kind: Task["kind"];
  source: SourceId | null;
  status: "ok" | "error" | "skipped";
  reason: string;
  requests: number;
  changed: number;
  error?: string;
}

export interface TickReport {
  status: "ok" | "skipped" | "error";
  reason?: string;
  startedAt: string;
  durationMs: number;
  tasks: TaskOutcome[];
  changedMatches: number;
  revalidated: string[];
  error?: string;
}

export const LOCK_KEY = "ingestao";

class DeadlineError extends Error {
  constructor() {
    super("Sem tempo nesta execução");
    this.name = "DeadlineError";
  }
}

/** Conta os pedidos de cada fornecedor nesta execução e trava a football-data.org no limite por minuto. */
class TickBudget implements RequestBudget {
  readonly requests = new Map<SourceId, number>();
  constructor(
    private readonly inner: PolicyBudget,
    private readonly fdMax: number,
  ) {}
  async reserve(source: SourceId, priority: RequestPriority): Promise<boolean> {
    const used = this.requests.get(source) ?? 0;
    if (source === FD && used >= this.fdMax) return false;
    const ok = await this.inner.reserve(source, priority);
    if (ok) this.requests.set(source, used + 1);
    return ok;
  }
  record(usage: UsageRecord): Promise<void> {
    return this.inner.record(usage);
  }
  count(source: SourceId): number {
    return this.requests.get(source) ?? 0;
  }
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function runTick(options: TickOptions): Promise<TickReport> {
  const config = options.config ?? INGESTION_CONFIG;
  const catalog = options.catalog ?? COMPETITION_CATALOG;
  const now = options.now ?? (() => new Date());
  const clock = options.clock ?? (() => Date.now());
  const log = options.log ?? (() => undefined);
  const holder = options.holder ?? `worker-${globalThis.crypto.randomUUID()}`;
  const store = new IngestionStore(options.rpc);
  const startedAt = now().toISOString();
  const startedClock = clock();
  const deadline = startedClock + config.tickBudgetMs;
  const report: TickReport = { status: "ok", startedAt, durationMs: 0, tasks: [], changedMatches: 0, revalidated: [] };

  if (!(await store.acquireLock(LOCK_KEY, holder, config.lockSeconds))) {
    return { ...report, status: "skipped", reason: "Outra execução está a decorrer" };
  }

  let tickJob: string | null = null;
  let usage: RpcUsageStore | null = null;
  const tags = new Set<string>();
  try {
    tickJob = await store.jobStart("execucao", now());
    let ctx = await store.context(now());
    usage = new RpcUsageStore(store, ctx.quota, now().toISOString().slice(0, 10));
    const policy = new PolicyBudget(usage, BUDGET_POLICY, now);
    const budget = new TickBudget(policy, config.fdMaxRequestsPerTick);
    const baseSleep = options.sleep ?? realSleep;
    const sleep = async (ms: number) => {
      if (clock() + ms > deadline) throw new DeadlineError();
      await baseSleep(ms);
    };
    const fd = options.keys.footballData ? new FootballDataOrgProvider({ apiKey: options.keys.footballData, budget, fetch: options.fetch, sleep }) : null;
    const hl = options.keys.highlightly ? new HighlightlyProvider({ apiKey: options.keys.highlightly, budget, fetch: options.fetch, sleep }) : null;
    const available: Partial<Record<SourceId, boolean>> = { [FD]: !!fd, [HL]: !!hl };
    const blocked = new Set<SourceId>();
    const linkedPrimary = new Set<string>();

    const execute = async (phase: PlanPhase) => {
      const tasks = plan({ now: now(), ctx, catalog, available, hlRemaining: await policy.remaining(HL), config }, phase);
      for (const task of tasks) {
        const outcome: TaskOutcome = { id: task.id, kind: task.kind, source: task.source, status: "ok", reason: task.reason, requests: 0, changed: 0 };
        report.tasks.push(outcome);
        if (task.source && blocked.has(task.source)) {
          outcome.status = "skipped";
          outcome.reason = `${task.source} indisponível nesta execução`;
          continue;
        }
        const perRequestMs = task.source === FD ? 7_000 : task.source === HL ? 2_000 : 500;
        if (clock() + Math.max(1, task.cost) * perRequestMs > deadline) {
          outcome.status = "skipped";
          outcome.reason = "sem tempo nesta execução";
          continue;
        }
        const before = task.source ? budget.count(task.source) : 0;
        const job = task.job ? await store.jobStart(task.job, now()) : null;
        try {
          const changed = await runTask(task);
          outcome.changed = changed;
          if (job) await store.jobFinish(job, "ok", { changed, reason: task.reason }, null, now());
          for (const also of task.alsoCompletes ?? []) await store.jobFinish(await store.jobStart(also, now()), "ok", { by: task.id }, null, now());
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (error instanceof BudgetExhaustedError || error instanceof DeadlineError) {
            outcome.status = "skipped";
            outcome.reason = error instanceof DeadlineError ? "sem tempo nesta execução" : "sem quota para esta prioridade";
            if (job) await store.jobFinish(job, "skipped", null, message, now());
          } else {
            outcome.status = "error";
            outcome.error = message;
            if (error instanceof ProviderShapeError) outcome.error += ` (${error.issues.join("; ")})`;
            if (job) await store.jobFinish(job, "error", null, outcome.error, now());
            log(`Tarefa ${task.id} falhou: ${outcome.error}`);
          }
          // Fornecedor em baixo ou a recusar: não insistir nesta execução.
          if (task.source && (error instanceof CircuitOpenError || error instanceof DeadlineError || (error instanceof ProviderError && (error.status === null || error.status === 401 || error.status === 403 || error.status === 429 || error.status >= 500)))) {
            blocked.add(task.source);
          }
        } finally {
          outcome.requests = task.source ? budget.count(task.source) - before : 0;
        }
      }
      return tasks.length;
    };

    const ingest = async (source: SourceId, slug: string, matches: readonly IngestMatch[]) => {
      if (!matches.length) return 0;
      const result = await store.ingestMatches(source, slug, matches, now());
      for (const e of result.errors) log(`Jogo ${e.externalId ?? "?"} de ${source} não entrou: ${e.error}`);
      noteChanged(slug, result.changed);
      if (result.created > 0) tags.add(CACHE_TAGS.competition(slug));
      return result.changed.length + result.created;
    };

    const noteChanged = (slug: string, changed: readonly ChangedMatch[]) => {
      report.changedMatches += changed.length;
      if (!changed.length) return;
      tags.add(CACHE_TAGS.competition(slug));
      tags.add(CACHE_TAGS.standings(slug)); // classificação provisória durante os jogos
      for (const m of changed) {
        tags.add(CACHE_TAGS.match(m.slug));
        // Um jogo que termina (ou um resultado final corrigido) muda os dados da época.
        if (FINISHED_STATUSES.has(m.status)) tags.add(CACHE_TAGS.season(slug));
        if (m.homeTeam) tags.add(CACHE_TAGS.team(m.homeTeam));
        if (m.awayTeam) tags.add(CACHE_TAGS.team(m.awayTeam));
        if (m.kickoff) for (const tz of TAG_TIME_ZONES) tags.add(CACHE_TAGS.day(dayKey(m.kickoff, tz)));
      }
    };

    const slugByExternal = (source: SourceId, externalId: string) =>
      ctx.competitions.find((c) => c.sources.some((s) => s.source === source && s.externalId === externalId))?.slug ?? null;

    const runTask = async (task: Task): Promise<number> => {
      switch (task.kind) {
        case "catalog": {
          await store.upsertCatalog(catalogPayload(catalog));
          tags.add(CACHE_TAGS.competitions);
          return 0;
        }
        case "maintenance": {
          await store.prune(30);
          return 0;
        }
        case "discover":
          return task.source === FD ? discoverFd(task) : discoverHl(task);
        case "season": {
          const matches =
            task.source === FD
              ? await fd!.matchesByCompetition(task.competition.externalId, {}, "background")
              : await hl!.matchesByCompetition(task.competition.externalId, { season: task.seasonParam ?? undefined }, "background");
          return ingest(task.source!, task.competition.slug, matches);
        }
        case "fixtures": {
          const matches = await fd!.matchesByCompetition(task.competition.externalId, { dateFrom: task.dateFrom, dateTo: task.dateTo }, "fixtures");
          return ingest(FD, task.competition.slug, matches);
        }
        case "day": {
          let changed = 0;
          if (task.source === FD) {
            const matches = await fd!.matchesByDate(task.day, task.competitions.map((c) => c.externalId), task.priority);
            const bySlug = new Map<string, IngestMatch[]>();
            for (const m of matches) {
              const slug = slugByExternal(FD, m.competition.id);
              if (slug) bySlug.set(slug, [...(bySlug.get(slug) ?? []), m]);
            }
            for (const [slug, list] of bySlug) changed += await ingest(FD, slug, list);
          } else {
            for (const c of task.competitions) {
              changed += await ingest(HL, c.slug, await hl!.matchesByDate(task.day, [c.externalId], task.priority));
            }
          }
          return changed;
        }
        case "detail": {
          const detail = await hl!.matchDetail(task.externalId, { lineups: task.lineups }, task.priority);
          const fetchedAt = now();
          const changed = await ingest(HL, task.competition.slug, [detail.match]);
          const result = await store.ingestDetail(HL, task.externalId, detail, fetchedAt);
          if ("matchId" in result) tags.add(CACHE_TAGS.match(slugOf(task.matchId) ?? ""));
          const stats = await store.ingestStats(HL, task.externalId, detail, fetchedAt);
          if (stats && "matchId" in stats && stats.teams + stats.players > 0) {
            // Estatísticas novas mudam a época: páginas de equipas, jogadores e comparações dessa competição.
            tags.add(CACHE_TAGS.match(slugOf(task.matchId) ?? ""));
            tags.add(CACHE_TAGS.season(task.competition.slug));
          }
          return changed;
        }
        case "lineups": {
          const lineups = await hl!.lineups(task.externalId, "lineups");
          const result = await store.ingestDetail(HL, task.externalId, { lineups }, now());
          if ("matchId" in result && lineups.length) tags.add(CACHE_TAGS.match(slugOf(task.matchId) ?? ""));
          return 0;
        }
        case "standings": {
          const tables =
            task.source === FD
              ? await fd!.standings(task.competition.externalId, undefined, "standings")
              : await hl!.standings(task.competition.externalId, task.seasonParam ?? undefined, "standings");
          const result = await store.ingestStandings(task.source!, task.competition.slug, tables, now());
          tags.add(CACHE_TAGS.standings(task.competition.slug));
          tags.add(CACHE_TAGS.competition(task.competition.slug));
          return "rows" in result ? result.rows : 0;
        }
      }
    };

    const slugOf = (matchId: string) => ctx.matches.find((m) => m.id === matchId)?.slug ?? null;

    const hasPrimary = (slug: string) => linkedPrimary.has(slug) || !!ctx.competitions.find((c) => c.slug === slug)?.sources.some((s) => s.role === "primary");

    const discoverFd = async (task: Extract<Task, { kind: "discover" }>) => {
      const competitions = await fd!.listCompetitions("background");
      let linked = 0;
      for (const entry of catalog) {
        if (!entry.fdCode || !task.slugs.includes(entry.slug)) continue;
        const found = competitions.find((c) => c.code === entry.fdCode);
        if (!found) continue;
        // Nunca troca a fonte principal de uma competição que já a tem: criaria jogos duplicados.
        const current = ctx.competitions.find((c) => c.slug === entry.slug)?.sources ?? [];
        const role = current.some((s) => s.role === "primary" && s.source !== FD) ? "secondary" : "primary";
        await store.linkCompetition(entry.slug, FD, found.ref.id, role);
        if (role === "primary") linkedPrimary.add(entry.slug);
        if (found.currentSeason) await store.setCurrentSeason(entry.slug, found.currentSeason.label, found.currentSeason.startDate, found.currentSeason.endDate);
        linked++;
      }
      if (linked) tags.add(CACHE_TAGS.competitions);
      return linked;
    };

    const discoverHl = async (task: Extract<Task, { kind: "discover" }>) => {
      const entries = catalog.filter((c) => task.slugs.includes(c.slug));
      let linked = 0;
      for (const countryCode of task.countryCodes) {
        const leagues = await hl!.listCompetitions("background", countryCode ? { countryCode } : {});
        const candidates = leagues.map((l) => ({ id: l.ref.id, name: l.name, countryCode: l.areaCode, seasons: l.seasons ?? [] }));
        const sameCountry = entries.filter((e) => (e.hl?.countryCode ?? null) === countryCode);
        for (const a of assignLeagues(sameCountry, candidates)) {
          if (a.alternatives.length) {
            log(`Liga ambígua para ${a.slug}: ${[a.league, ...a.alternatives].map((l) => `${l.name} (${l.id})`).join(", ")}. Fica por ligar.`);
            continue;
          }
          const season = [...a.league.seasons].sort().at(-1) ?? null;
          const role = hasPrimary(a.slug) ? "secondary" : "primary";
          await store.linkCompetition(a.slug, HL, a.league.id, role, season);
          if (role === "primary") linkedPrimary.add(a.slug);
          linked++;
        }
      }
      if (linked) tags.add(CACHE_TAGS.competitions);
      return linked;
    };

    const polls = await execute("poll");
    // As leituras ao vivo mudam o estado: o resto planeia-se já com ele (ex.: eventos do golo agora visto).
    if (polls > 0) ctx = await store.context(now());
    await execute("rest");

    await usage.flush();
    if (options.revalidate && tags.size) report.revalidated = await revalidate(options.revalidate, [...tags], options.fetch, log);
    report.status = report.tasks.some((t) => t.status === "error") ? "error" : "ok";
  } catch (error) {
    report.status = "error";
    report.error = error instanceof Error ? error.message : String(error);
    log(`Execução falhou: ${report.error}`);
  } finally {
    report.durationMs = clock() - startedClock;
    try {
      if (usage?.pending.length) await usage.flush();
      if (tickJob) await store.jobFinish(tickJob, report.status === "error" ? "error" : "ok", summarize(report), report.error ?? null, now());
    } finally {
      await store.releaseLock(LOCK_KEY, holder);
    }
  }
  return report;
}

/** Resumo para sync_jobs (sem dados pessoais nem chaves). */
export function summarize(report: TickReport) {
  return {
    durationMs: report.durationMs,
    changedMatches: report.changedMatches,
    revalidated: report.revalidated.length,
    tasks: report.tasks.map((t) => ({ id: t.id, status: t.status, requests: t.requests, changed: t.changed, ...(t.error ? { error: t.error.slice(0, 300) } : {}) })),
  };
}

/** Pede à app que invalide a cache destas etiquetas (rota /api/revalidar, com segredo). */
export async function revalidate(target: { url: string; secret: string }, tags: string[], fetchImpl?: FetchLike, log: (l: string) => void = () => undefined): Promise<string[]> {
  const doFetch = fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const done: string[] = [];
  for (let i = 0; i < tags.length; i += 100) {
    const batch = tags.slice(i, i + 100);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      try {
        const res = await doFetch(`${target.url.replace(/\/+$/, "")}/api/revalidar`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-revalidacao-segredo": target.secret },
          body: JSON.stringify({ tags: batch }),
          signal: controller.signal,
        });
        if (res.ok) done.push(...batch);
        else log(`Invalidação da cache respondeu ${res.status}`);
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      log(`Invalidação da cache falhou: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return done;
}

export type { IngestContext };
