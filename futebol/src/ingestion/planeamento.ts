import type { CompetitionCatalogEntry } from "@/config/competicoes";
import type { IngestionConfig } from "@/config/ingestao";
import { addDays, dayKey } from "@/domain/time";
import type { SourceId } from "@/domain/types";
import type { RequestPriority } from "@/providers/http";
import type { ContextCompetition, ContextMatch, IngestContext, SourceObservation } from "./armazem";

/**
 * Planeamento de cada execução do worker (secção 8.5). Função pura: recebe o estado guardado
 * (ingest_context) e a hora, devolve a lista de tarefas por ordem de prioridade.
 *
 * - O número de pedidos depende só do calendário e do que mudou, nunca do número de utilizadores.
 * - Só se acompanham ao vivo competições com jogos a decorrer (ou prestes a começar).
 * - Pedidos de vários jogos de uma vez: um pedido por dia na football-data.org, um por liga na Highlightly.
 * - Cada resposta final guarda-se e não se volta a pedir (detail_final, lineups_confirmed).
 */

export const FD: SourceId = "football-data.org";
export const HL: SourceId = "highlightly";
const LISBON = "Europe/Lisbon";

/** Igual a public.status_rank (SQL): ordem de avanço do estado de um jogo. */
export function statusRank(status: string): number {
  switch (status) {
    case "scheduled":
    case "time_tbd":
      return 0;
    case "postponed":
    case "cancelled":
      return 1;
    case "first_half":
    case "in_progress":
      return 2;
    case "half_time":
    case "suspended":
    case "interrupted":
      return 3;
    case "second_half":
      return 4;
    case "break":
      return 5;
    case "extra_time":
      return 6;
    case "penalties":
      return 7;
    case "abandoned":
      return 8;
    case "finished":
    case "awarded":
    case "walkover":
      return 9;
    default:
      return -1;
  }
}

const isFinal = (status: string) => statusRank(status) === 9;
const isLive = (status: string) => statusRank(status) >= 2 && statusRank(status) <= 7;
const isPending = (status: string) => statusRank(status) === 0;

export interface CompetitionRef {
  slug: string;
  externalId: string;
}

interface TaskBase {
  /** Identificador legível (registos e testes). */
  id: string;
  priority: RequestPriority;
  /** Fornecedor a quem se pede (null: só base de dados). */
  source: SourceId | null;
  /** Pedidos estimados. */
  cost: number;
  /** Tipo registado em sync_jobs quando corre bem (null: não se regista à parte). */
  job: string | null;
  /** Outras tarefas que esta também cumpre (ex.: a época inteira inclui o calendário). */
  alsoCompletes?: string[];
  reason: string;
}

export type Task = TaskBase &
  (
    | { kind: "catalog" }
    | { kind: "maintenance" }
    | { kind: "discover"; slugs: string[]; countryCodes: (string | null)[] }
    | { kind: "season"; competition: CompetitionRef; seasonParam: string | null }
    | { kind: "fixtures"; competition: CompetitionRef; dateFrom: string; dateTo: string }
    | { kind: "day"; day: string; competitions: CompetitionRef[] }
    | { kind: "detail"; competition: CompetitionRef; matchId: string; externalId: string; lineups: boolean }
    | { kind: "lineups"; competition: CompetitionRef; matchId: string; externalId: string }
    | { kind: "standings"; competition: CompetitionRef; seasonParam: string | null }
  );

export interface PlanInput {
  now: Date;
  ctx: IngestContext;
  catalog: readonly CompetitionCatalogEntry[];
  /** Fornecedores com chave configurada. */
  available: Partial<Record<SourceId, boolean>>;
  /** Pedidos que restam hoje na Highlightly (null: sem limite conhecido). */
  hlRemaining: number | null;
  config: IngestionConfig;
}

/** «poll»: só as leituras ao vivo (correm primeiro); «rest»: tudo o resto, já com o estado atualizado. */
export type PlanPhase = "poll" | "rest" | "all";

const PRIORITY_ORDER: RequestPriority[] = ["live", "lineups", "post_match", "standings", "fixtures", "background", "audit"];

export function plan(input: PlanInput, phase: PlanPhase = "all"): Task[] {
  const tasks: Task[] = [];
  if (phase !== "rest") tasks.push(...planPolls(input));
  if (phase !== "poll") tasks.push(...planRest(input));
  // Primeiro o que não custa pedidos (catálogo, limpeza); depois por prioridade, mantendo a ordem.
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const sa = a.t.source === null ? -1 : PRIORITY_ORDER.indexOf(a.t.priority);
      const sb = b.t.source === null ? -1 : PRIORITY_ORDER.indexOf(b.t.priority);
      return sa - sb || a.i - b.i;
    })
    .map(({ t }) => t);
}

// ————————————————————————————————————————————————————————————————
// Utilitários
// ————————————————————————————————————————————————————————————————

function helpers(input: PlanInput) {
  const nowMs = input.now.getTime();
  const { ctx, config } = input;
  const minutesSince = (iso: string | null | undefined) => (iso ? (nowMs - Date.parse(iso)) / 60_000 : Infinity);
  const comps = new Map(ctx.competitions.map((c) => [c.slug, c]));
  const sourceOf = (c: ContextCompetition | undefined, source: SourceId) => c?.sources.find((s) => s.source === source) ?? null;
  const primaryOf = (c: ContextCompetition | undefined) => c?.sources.find((s) => s.role === "primary") ?? null;
  const obsOf = (m: ContextMatch, source: SourceId): SourceObservation | null => m.sources.find((s) => s.source === source) ?? null;
  /** Correu bem há menos de «minutes» minutos (ou falhou há menos de 30 min: não insiste a cada minuto). */
  const fresh = (job: string, minutes: number) => minutesSince(ctx.lastRuns[job]) < minutes || minutesSince(ctx.lastErrors[job]) < Math.min(30, minutes);
  const sinceKickoff = (m: ContextMatch) => minutesSince(m.kickoff);
  /** Jogo por acompanhar ao vivo: por começar ou a decorrer, dentro da janela à volta do início. */
  const following = (m: ContextMatch) => {
    if (!m.kickoff) return false;
    const since = sinceKickoff(m);
    if (since < -config.liveFromMinutesBefore) return false;
    if (isPending(m.status)) return since <= config.liveUntilMinutesAfter;
    if (isLive(m.status)) return since <= 6 * 60;
    return false;
  };
  /** Jogo que já terminou para nós mas que esta fonte ainda não deu por terminado. */
  const awaitingFinal = (m: ContextMatch, source: SourceId) => {
    const o = obsOf(m, source);
    return isFinal(m.status) && o !== null && !isFinal(o.status) && sinceKickoff(m) <= config.liveUntilMinutesAfter;
  };
  const hlCompetitions = () => {
    const ordered = [...config.highlightly, ...ctx.competitions.map((c) => c.slug)];
    return [...new Set(ordered)].map((slug) => comps.get(slug)).filter((c): c is ContextCompetition => !!c && !!sourceOf(c, HL));
  };
  return { nowMs, minutesSince, comps, sourceOf, primaryOf, obsOf, fresh, sinceKickoff, following, awaitingFinal, hlCompetitions };
}

function utcDay(iso: string): string {
  return iso.slice(0, 10);
}

function groupBy<T>(items: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    out.set(k, [...(out.get(k) ?? []), item]);
  }
  return out;
}

function uniqueCompetitions(matches: readonly ContextMatch[], refOf: (slug: string) => CompetitionRef | null): CompetitionRef[] {
  const out = new Map<string, CompetitionRef>();
  for (const m of matches) {
    const ref = refOf(m.competitionSlug);
    if (ref) out.set(ref.slug, ref);
  }
  return [...out.values()];
}

/**
 * Intervalo entre leituras ao vivo na Highlightly, pela quota que sobra: reserva primeiro o que
 * falta para os onzes, os detalhes finais e os golos esperados, e reparte o resto pelos minutos de jogo.
 */
export function hlLiveIntervalMinutes(input: PlanInput): number {
  const { config, ctx } = input;
  const h = helpers(input);
  const min = config.hlLiveMinIntervalMinutes;
  const max = config.hlLiveMaxIntervalMinutes;
  if (input.hlRemaining === null) return min;
  const today = dayKey(input.now, LISBON);
  const hlSlugs = new Set(h.hlCompetitions().map((c) => c.slug));
  const todays = ctx.matches.filter(
    (m) => hlSlugs.has(m.competitionSlug) && m.kickoff && dayKey(m.kickoff, LISBON) === today && (isPending(m.status) || isLive(m.status)),
  );
  const lineups = todays.filter((m) => h.sinceKickoff(m) < config.lineupsUntilMinutesAfter && !h.obsOf(m, HL)?.lineupsConfirmed).length;
  const finals = todays.filter((m) => !h.obsOf(m, HL)?.detailFinal).length;
  const goals = Math.ceil(todays.length * config.goalsPerMatch);
  const available = input.hlRemaining - lineups - finals - goals;
  if (available <= 0) return max;

  // Minutos de jogo ainda por acompanhar, por liga (cada leitura cobre os jogos de uma liga).
  let liveMinutes = 0;
  for (const [, matches] of groupBy(todays, (m) => m.competitionSlug)) {
    const spans = matches
      .map((m) => {
        const start = Math.max(h.nowMs, Date.parse(m.kickoff!));
        return [start, Date.parse(m.kickoff!) + config.matchMinutes * 60_000] as const;
      })
      .filter(([s, e]) => e > s)
      .sort((a, b) => a[0] - b[0]);
    let end = 0;
    for (const [s, e] of spans) {
      if (e <= end) continue;
      liveMinutes += (e - Math.max(s, end)) / 60_000;
      end = e;
    }
  }
  return Math.min(max, Math.max(min, Math.ceil(liveMinutes / available)));
}

// ————————————————————————————————————————————————————————————————
// Leituras ao vivo
// ————————————————————————————————————————————————————————————————

function planPolls(input: PlanInput): Task[] {
  const { ctx } = input;
  const h = helpers(input);
  const tasks: Task[] = [];

  // football-data.org: um pedido por dia (UTC) com todas as competições que têm jogos a decorrer.
  if (input.available[FD]) {
    const fdRef = (slug: string): CompetitionRef | null => {
      const s = h.sourceOf(h.comps.get(slug), FD);
      return s ? { slug, externalId: s.externalId } : null;
    };
    const live = ctx.matches.filter((m) => fdRef(m.competitionSlug) && (h.following(m) || h.awaitingFinal(m, FD)));
    for (const [day, matches] of groupBy(live, (m) => utcDay(m.kickoff!))) {
      tasks.push({
        kind: "day",
        id: `ao-vivo:${FD}:${day}`,
        source: FD,
        priority: "live",
        cost: 1,
        job: null,
        day,
        competitions: uniqueCompetitions(matches, fdRef),
        reason: `${matches.length} jogo(s) a decorrer ou prestes a começar`,
      });
    }
  }

  // Highlightly: uma leitura por liga, ao ritmo que a quota permite.
  if (input.available[HL]) {
    const interval = hlLiveIntervalMinutes(input);
    for (const comp of h.hlCompetitions()) {
      const hl = h.sourceOf(comp, HL)!;
      const live = ctx.matches.filter((m) => m.competitionSlug === comp.slug && (h.following(m) || h.awaitingFinal(m, HL)));
      for (const [day, matches] of groupBy(live, (m) => dayKey(m.kickoff!, LISBON))) {
        const lastRead = matches
          .map((m) => h.obsOf(m, HL)?.fetchedAt ?? null)
          .filter((v): v is string => v !== null)
          .sort()
          .at(-1);
        if (lastRead && h.minutesSince(lastRead) < interval) continue;
        tasks.push({
          kind: "day",
          id: `ao-vivo:${HL}:${comp.slug}:${day}`,
          source: HL,
          priority: "live",
          cost: 1,
          job: null,
          day,
          competitions: [{ slug: comp.slug, externalId: hl.externalId }],
          reason: `${matches.length} jogo(s) ao vivo; leitura a cada ${interval} min pela quota`,
        });
      }
    }
  }
  return tasks;
}

// ————————————————————————————————————————————————————————————————
// Restantes tarefas
// ————————————————————————————————————————————————————————————————

function planRest(input: PlanInput): Task[] {
  const { ctx, config, catalog } = input;
  const h = helpers(input);
  const tasks: Task[] = [];
  const hours = (n: number) => n * 60;

  if (!h.fresh("catalogo", hours(config.catalogEveryHours))) {
    tasks.push({ kind: "catalog", id: "catalogo", source: null, priority: "background", cost: 0, job: "catalogo", reason: "catálogo de competições" });
  }
  if (!h.fresh("manutencao", hours(config.maintenanceEveryHours))) {
    tasks.push({ kind: "maintenance", id: "manutencao", source: null, priority: "background", cost: 0, job: "manutencao", reason: "limpeza de registos antigos" });
  }

  // Descoberta: IDs obtidos do fornecedor, nunca de memória.
  if (input.available[FD] && !h.fresh(`descobrir:${FD}`, hours(config.discoverEveryHours))) {
    const slugs = catalog.filter((c) => c.fdCode).map((c) => c.slug);
    tasks.push({ kind: "discover", id: `descobrir:${FD}`, source: FD, priority: "background", cost: 1, job: `descobrir:${FD}`, slugs, countryCodes: [], reason: "competições da subscrição" });
  }
  if (input.available[HL]) {
    const missing = config.highlightly.filter((slug) => !h.sourceOf(h.comps.get(slug), HL));
    if (missing.length && !h.fresh(`descobrir:${HL}`, hours(config.discoverEveryHours))) {
      const countryCodes = [...new Set(missing.map((slug) => catalog.find((c) => c.slug === slug)?.hl?.countryCode ?? null))];
      tasks.push({
        kind: "discover",
        id: `descobrir:${HL}`,
        source: HL,
        priority: "background",
        cost: countryCodes.length,
        job: `descobrir:${HL}`,
        slugs: missing,
        countryCodes,
        reason: `ligas por ligar: ${missing.join(", ")}`,
      });
    }
  }

  for (const comp of ctx.competitions) {
    const primary = h.primaryOf(comp);
    if (!primary) continue;
    const source = primary.source as SourceId;
    if (!input.available[source]) continue;
    const ref = { slug: comp.slug, externalId: primary.externalId };

    // Época inteira (cria equipas, fases e jogos) e calendário dos próximos dias.
    const seasonJob = `epoca:${comp.slug}`;
    const fixturesJob = `calendario:${comp.slug}`;
    const seasonDue = !h.fresh(seasonJob, config.seasonEveryDays * 24 * 60);
    if (seasonDue) {
      tasks.push({
        kind: "season",
        id: seasonJob,
        source,
        priority: "background",
        cost: source === FD ? 1 : 4,
        job: seasonJob,
        alsoCompletes: [fixturesJob],
        competition: ref,
        seasonParam: primary.seasonParam,
        reason: "época inteira",
      });
    } else if (source === FD && !h.fresh(fixturesJob, hours(config.fixturesEveryHours))) {
      const today = utcDay(input.now.toISOString());
      tasks.push({
        kind: "fixtures",
        id: fixturesJob,
        source,
        priority: "fixtures",
        cost: 1,
        job: fixturesJob,
        competition: ref,
        dateFrom: addDays(today, -1),
        dateTo: addDays(today, 8),
        reason: "calendário dos próximos dias",
      });
    }

    // Classificação: depois de a fonte principal dar um jogo por terminado, 1 h depois, e uma vez por dia.
    if (comp.type === "league" || comp.type === "league_cup") {
      const job = `classificacao:${comp.slug}`;
      const last = ctx.lastRuns[job] ? Date.parse(ctx.lastRuns[job]) : -Infinity;
      const recentError = h.minutesSince(ctx.lastErrors[job]) < 30;
      let reason: string | null = null;
      if (h.minutesSince(ctx.lastRuns[job]) >= hours(config.standingsEveryHours)) reason = "atualização diária";
      for (const m of ctx.matches) {
        if (m.competitionSlug !== comp.slug) continue;
        const o = h.obsOf(m, source);
        if (!o || !isFinal(o.status) || !o.statusChangedAt) continue;
        const finalAt = Date.parse(o.statusChangedAt);
        const recheck = finalAt + config.standingsRecheckMinutes * 60_000;
        if (finalAt > last) reason = "jogo terminado";
        else if (recheck <= h.nowMs && last < recheck) reason = "nova leitura 1 h depois do fim";
      }
      if (reason && !recentError) {
        tasks.push({ kind: "standings", id: job, source, priority: "standings", cost: 1, job, competition: ref, seasonParam: primary.seasonParam, reason });
      }
    }
  }

  // Verificação do resultado final, 1 h e 24 h depois do fim (só na fonte principal e sem limite diário).
  if (input.available[FD]) {
    const fdPrimary = (slug: string): CompetitionRef | null => {
      const p = h.primaryOf(h.comps.get(slug));
      return p && p.source === FD ? { slug, externalId: p.externalId } : null;
    };
    const due = ctx.matches.filter((m) => {
      if (!m.kickoff || !fdPrimary(m.competitionSlug) || statusRank(m.status) === 1) return false;
      const o = h.obsOf(m, FD);
      if (!o) return false;
      return config.verifyAfterMinutes.some((after) => {
        const at = Date.parse(m.kickoff!) + (config.matchMinutes + after) * 60_000;
        return at <= h.nowMs && Date.parse(o.fetchedAt) < at;
      });
    });
    for (const [day, matches] of groupBy(due, (m) => utcDay(m.kickoff!))) {
      tasks.push({
        kind: "day",
        id: `verificar:${FD}:${day}`,
        source: FD,
        priority: "post_match",
        cost: 1,
        job: null,
        day,
        competitions: uniqueCompetitions(matches, fdPrimary),
        reason: `verificação de ${matches.length} resultado(s) final(is)`,
      });
    }
  }

  if (input.available[HL]) tasks.push(...planHighlightly(input));
  return tasks;
}

function planHighlightly(input: PlanInput): Task[] {
  const { ctx, config } = input;
  const h = helpers(input);
  const tasks: Task[] = [];
  const today = dayKey(input.now, LISBON);

  for (const comp of h.hlCompetitions()) {
    if (comp.minors) continue; // formação: só resultados e classificações de equipas (secção 11)
    const hl = h.sourceOf(comp, HL)!;
    const ref = { slug: comp.slug, externalId: hl.externalId };
    const matches = ctx.matches.filter((m) => m.competitionSlug === comp.slug);

    // Uma vez por dia: liga os jogos de hoje aos IDs da Highlightly (sem isto não há eventos nem onzes).
    const todays = matches.filter((m) => m.kickoff && dayKey(m.kickoff, LISBON) === today);
    const dayJob = `hl-dia:${comp.slug}:${today}`;
    if (todays.some((m) => !h.obsOf(m, HL)) && !h.fresh(dayJob, 24 * 60)) {
      tasks.push({ kind: "day", id: dayJob, source: HL, priority: "fixtures", cost: 1, job: dayJob, day: today, competitions: [ref], reason: "ligar os jogos de hoje" });
    }

    for (const m of matches) {
      const o = h.obsOf(m, HL);
      if (!o) continue;
      const goals = (o.homeScore ?? 0) + (o.awayScore ?? 0);
      const detailGoals = o.detailGoals ?? 0;
      const cooledDown = h.minutesSince(o.detailFetchedAt) >= config.hlDetailCooldownMinutes;
      const since = h.sinceKickoff(m);
      const base = { competition: ref, matchId: m.id, externalId: o.externalId, source: HL } as const;

      if (isFinal(o.status) && !o.detailFinal && cooledDown) {
        // Detalhe final: uma só vez (com os onzes, se ainda faltarem e a fonte ainda os servir).
        const lineups = !o.lineupsConfirmed && since <= config.lineupsAvailableUntilMinutesAfter;
        tasks.push({ ...base, kind: "detail", id: `detalhe-final:${m.slug}`, priority: "post_match", cost: lineups ? 2 : 1, job: null, lineups, reason: "jogo terminado" });
        continue;
      }
      if (o.detailFinal && goals !== detailGoals && m.kickoff) {
        // Eventos finais incompletos: uma nova tentativa 1 h depois do fim.
        const at = Date.parse(m.kickoff) + (config.matchMinutes + 60) * 60_000;
        if (at <= h.nowMs && (!o.detailFetchedAt || Date.parse(o.detailFetchedAt) < at)) {
          tasks.push({ ...base, kind: "detail", id: `detalhe-revisto:${m.slug}`, priority: "post_match", cost: 1, job: null, lineups: false, reason: "eventos finais incompletos" });
        }
        continue;
      }
      if (isLive(o.status) && goals !== detailGoals && cooledDown) {
        tasks.push({ ...base, kind: "detail", id: `golo:${m.slug}`, priority: "live", cost: 1, job: null, lineups: false, reason: `resultado ${o.homeScore}-${o.awayScore}, eventos com ${detailGoals} golo(s)` });
        continue;
      }
      if (
        (isPending(m.status) || isLive(m.status)) &&
        !o.lineupsConfirmed &&
        since >= -config.lineupsFromMinutesBefore &&
        since <= config.lineupsUntilMinutesAfter &&
        h.minutesSince(o.lineupsFetchedAt) >= config.lineupsRetryMinutes
      ) {
        tasks.push({ ...base, kind: "lineups", id: `onzes:${m.slug}`, priority: "lineups", cost: 1, job: null, reason: "onzes" });
      }
    }
  }
  return tasks;
}
