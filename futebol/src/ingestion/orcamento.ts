import { COMPETITION_CATALOG } from "@/config/competicoes";
import type { SourceId } from "@/domain/types";
import type { RequestBudget, RequestPriority, UsageRecord } from "@/providers/http";

/**
 * Orçamento de pedidos aos fornecedores (secção 8.5).
 *
 * - Conta o consumo diário por fornecedor e lê os cabeçalhos de quota quando existem.
 * - Reserva quota para os jogos ao vivo: cada prioridade só avança se, depois do pedido,
 *   sobrar pelo menos o «piso» dessa prioridade. Quando a quota baixa, os pedidos menos
 *   importantes param primeiro e o ao vivo é o último a parar.
 * - O consumo nunca depende do número de utilizadores: só o worker de ingestão usa isto.
 */

export interface SourcePolicy {
  /** Pedidos por dia (null = sem limite diário, só limite por minuto). */
  dailyLimit: number | null;
  /** Quanto tem de sobrar, depois do pedido, para cada prioridade avançar. */
  floor: Record<RequestPriority, number>;
}

const NO_FLOOR: Record<RequestPriority, number> = { live: 0, lineups: 0, post_match: 0, fixtures: 0, standings: 0, background: 0, audit: 0 };

/**
 * Política por omissão. Highlightly Basic: 100 pedidos por dia (documentação, 20/12/2026).
 * O dia da quota conta-se em UTC até a auditoria confirmar quando o fornecedor reinicia o contador.
 */
export const BUDGET_POLICY: Partial<Record<SourceId, SourcePolicy>> = {
  "football-data.org": { dailyLimit: null, floor: NO_FLOOR },
  highlightly: {
    dailyLimit: 100,
    floor: { live: 0, lineups: 8, post_match: 8, standings: 25, fixtures: 25, background: 45, audit: 55 },
  },
};

export interface UsageStore {
  /** Pedidos já feitos hoje (dia UTC) a esta fonte. */
  countToday(source: SourceId, day: string): Promise<number>;
  /** Regista a reserva de um pedido (antes de o fazer). Deve ser atómico no armazenamento real. */
  reserve(source: SourceId, day: string, priority: RequestPriority, limit: number, floor: number): Promise<boolean>;
  record(usage: UsageRecord): Promise<void>;
}

/** Armazenamento em memória (testes e scripts). Na produção usa-se a função SQL reserve_api_quota. */
export class MemoryUsageStore implements UsageStore {
  private readonly counts = new Map<string, number>();
  readonly records: UsageRecord[] = [];

  async countToday(source: SourceId, day: string): Promise<number> {
    return this.counts.get(`${source}|${day}`) ?? 0;
  }

  async reserve(source: SourceId, day: string, _priority: RequestPriority, limit: number, floor: number): Promise<boolean> {
    const key = `${source}|${day}`;
    const used = this.counts.get(key) ?? 0;
    if (limit - (used + 1) < floor) return false;
    this.counts.set(key, used + 1);
    return true;
  }

  async record(usage: UsageRecord): Promise<void> {
    this.records.push(usage);
  }
}

/** Lê do cabeçalho de quota o número de pedidos que restam, se o fornecedor o enviar. */
export function remainingFromHeaders(headers: Record<string, string>): number | null {
  for (const [name, value] of Object.entries(headers)) {
    if (/remaining|available/i.test(name) && !/reset|minute/i.test(name)) {
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export class PolicyBudget implements RequestBudget {
  /** Restantes segundo o fornecedor (cabeçalho), quando conhecido; corrige a contagem local. */
  private readonly providerRemaining = new Map<SourceId, { day: string; remaining: number }>();

  constructor(
    private readonly store: UsageStore,
    private readonly policy: Partial<Record<SourceId, SourcePolicy>> = BUDGET_POLICY,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private day(): string {
    return this.now().toISOString().slice(0, 10);
  }

  async reserve(source: SourceId, priority: RequestPriority): Promise<boolean> {
    const p = this.policy[source];
    if (!p || p.dailyLimit === null) {
      return this.store.reserve(source, this.day(), priority, Number.MAX_SAFE_INTEGER, 0);
    }
    const day = this.day();
    const floor = p.floor[priority];
    const known = this.providerRemaining.get(source);
    if (known && known.day === day && known.remaining - 1 < floor) return false;
    return this.store.reserve(source, day, priority, p.dailyLimit, floor);
  }

  async record(usage: UsageRecord): Promise<void> {
    const remaining = remainingFromHeaders(usage.quotaHeaders);
    if (remaining !== null) this.providerRemaining.set(usage.source, { day: this.day(), remaining });
    await this.store.record(usage);
  }

  async remaining(source: SourceId): Promise<number | null> {
    const p = this.policy[source];
    if (!p || p.dailyLimit === null) return null;
    const used = await this.store.countToday(source, this.day());
    const local = p.dailyLimit - used;
    const known = this.providerRemaining.get(source);
    return known && known.day === this.day() ? Math.min(local, known.remaining) : local;
  }
}

// ————————————————————————————————————————————————————————————————
// Planeamento: quantos pedidos custa um dia (docs/CUSTOS.md)
// ————————————————————————————————————————————————————————————————

export interface ScenarioMatch {
  competition: string;
  /** Hora de início em Lisboa, «HH:MM». */
  kickoff: string;
  /** Acompanhado ao vivo com a Highlightly (prioridade: Liga Portugal e equipas mais seguidas). */
  detailed: boolean;
}

export interface Scenario {
  id: string;
  name: string;
  description: string;
  matches: ScenarioMatch[];
}

export interface PlanAssumptions {
  /** Duração de um jogo com intervalo e descontos, em minutos. */
  matchMinutes: number;
  /** Intervalo do polling à football-data.org enquanto há jogos (resultados com atraso). */
  fdPollSeconds: number;
  /** Atualizações do calendário dos próximos 7 dias por dia (8.5: a cada 6 h). */
  fdFixtureRefreshes: number;
  /** Golos esperados por jogo (cada mudança de resultado pede os eventos desse jogo). */
  goalsPerMatch: number;
  /** Pedidos de onzes por jogo acompanhado (8.5 ideal: a cada 5–10 min na última hora). */
  lineupRequestsPerMatch: number;
  /** Quota diária da Highlightly a planear. */
  hlDailyLimit: number;
}

export const DEFAULT_ASSUMPTIONS: PlanAssumptions = {
  matchMinutes: 115,
  fdPollSeconds: 60,
  fdFixtureRefreshes: 4,
  goalsPerMatch: 2.7,
  lineupRequestsPerMatch: 1,
  hlDailyLimit: 100,
};

export interface DayPlan {
  scenario: Scenario;
  fd: { fixtures: number; livePolling: number; postMatch: number; standings: number; total: number; peakPerMinute: number; liveMinutes: number };
  hl: {
    fixtures: number;
    lineups: number;
    goalEvents: number;
    postMatch: number;
    standings: number;
    fixed: number;
    leagueLiveMinutes: number;
    /** Pedidos que sobram para seguir o resultado ao vivo. */
    availableForLive: number;
    /** Intervalo médio possível entre atualizações ao vivo, em minutos (null se não há jogos). */
    liveIntervalMinutes: number | null;
    /** Pedidos necessários para atualizar de minuto a minuto (ideal da secção 8.5). */
    idealTotalAt60s: number;
    meets90s: boolean;
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Minutos (inteiros) em que há pelo menos um jogo a decorrer no conjunto dado. */
function liveMinuteSet(matches: readonly ScenarioMatch[], duration: number): Set<number> {
  const set = new Set<number>();
  for (const m of matches) {
    const start = toMinutes(m.kickoff);
    for (let t = start; t < start + duration; t++) set.add(t);
  }
  return set;
}

/** Competições do plano gratuito da football-data.org (as que têm código no catálogo). */
const inFootballDataFree = (slug: string) => Boolean(COMPETITION_CATALOG.find((c) => c.slug === slug)?.fdCode);

export function planDay(scenario: Scenario, a: PlanAssumptions = DEFAULT_ASSUMPTIONS, fdCovers: (slug: string) => boolean = inFootballDataFree): DayPlan {
  const all = scenario.matches.filter((m) => fdCovers(m.competition));
  const detailed = scenario.matches.filter((m) => m.detailed);

  // football-data.org: um pedido devolve os jogos do dia de todas as competições do plano.
  const liveMinutes = liveMinuteSet(all, a.matchMinutes).size;
  const fdLive = Math.ceil((liveMinutes * 60) / a.fdPollSeconds);
  const endSlots = new Set(all.map((m) => toMinutes(m.kickoff) + a.matchMinutes));
  const fdPost = endSlots.size * 2; // verificação 1 h e 24 h depois (8.5)
  const standingPairs = new Set(all.map((m) => `${m.competition}|${toMinutes(m.kickoff) + a.matchMinutes}`));
  const fdStandings = standingPairs.size;
  const fdTotal = a.fdFixtureRefreshes + fdLive + fdPost + fdStandings;
  // Pico: polling + classificações que acabam no mesmo minuto (o worker espalha-as pelo minuto seguinte).
  const perSlot = new Map<number, number>();
  for (const pair of standingPairs) {
    const slot = Number(pair.split("|")[1]);
    perSlot.set(slot, (perSlot.get(slot) ?? 0) + 1);
  }
  const peak = Math.ceil(60 / a.fdPollSeconds) + Math.max(0, ...perSlot.values());

  // Highlightly: só os jogos acompanhados.
  const leagues = [...new Set(detailed.map((m) => m.competition))];
  const hlFixtures = leagues.length; // jogos do dia por liga, uma vez por dia
  const hlLineups = Math.ceil(detailed.length * a.lineupRequestsPerMatch);
  const hlGoalEvents = Math.round(detailed.length * a.goalsPerMatch);
  const hlPost = detailed.length; // detalhe completo (eventos + estatísticas) no apito final
  const hlStandings = leagues.length; // classificação calculada por nós; a da fonte valida 1 vez por dia
  const fixed = hlFixtures + hlLineups + hlGoalEvents + hlPost + hlStandings;
  // Um pedido por liga devolve todos os jogos dela nesse dia: soma, por liga, os minutos com jogo.
  const leagueLiveMinutes = leagues.reduce((n, l) => n + liveMinuteSet(detailed.filter((m) => m.competition === l), a.matchMinutes).size, 0);
  const available = Math.max(0, a.hlDailyLimit - fixed);
  const interval = leagueLiveMinutes === 0 ? null : available === 0 ? Infinity : leagueLiveMinutes / available;
  const ideal = fixed + leagueLiveMinutes;

  return {
    scenario,
    fd: { fixtures: a.fdFixtureRefreshes, livePolling: fdLive, postMatch: fdPost, standings: fdStandings, total: fdTotal, peakPerMinute: peak, liveMinutes },
    hl: {
      fixtures: hlFixtures,
      lineups: hlLineups,
      goalEvents: hlGoalEvents,
      postMatch: hlPost,
      standings: hlStandings,
      fixed,
      leagueLiveMinutes,
      availableForLive: available,
      liveIntervalMinutes: interval === null ? null : Number.isFinite(interval) ? Math.round(interval * 10) / 10 : Infinity,
      idealTotalAt60s: ideal,
      meets90s: interval !== null && interval <= 1.5,
    },
  };
}

/** Cenários ilustrativos (não são um calendário real): servem para dimensionar a quota. */
export const SCENARIOS: Scenario[] = [
  {
    id: "terca",
    name: "Terça-feira normal (noite de Liga dos Campeões)",
    description:
      "9 jogos da Liga dos Campeões (2 às 17h45 e 7 às 20h00), dois deles com equipas portuguesas, e 8 jogos do Championship (19h45). Sem Liga Portugal.",
    matches: [
      { competition: "liga-dos-campeoes", kickoff: "17:45", detailed: false },
      { competition: "liga-dos-campeoes", kickoff: "17:45", detailed: false },
      ...Array.from({ length: 5 }, () => ({ competition: "liga-dos-campeoes", kickoff: "20:00", detailed: false })),
      { competition: "liga-dos-campeoes", kickoff: "20:00", detailed: true },
      { competition: "liga-dos-campeoes", kickoff: "20:00", detailed: true },
      ...Array.from({ length: 8 }, () => ({ competition: "championship", kickoff: "19:45", detailed: false })),
    ],
  },
  {
    id: "sabado",
    name: "Sábado cheio",
    description:
      "Liga Portugal (4 jogos: 15h30, 18h00, 20h30, 20h30), Liga 2 (3), Liga 3 (4) e as grandes ligas europeias e o Championship (35 jogos entre as 11h30 e as 20h00).",
    matches: [
      { competition: "liga-portugal", kickoff: "15:30", detailed: true },
      { competition: "liga-portugal", kickoff: "18:00", detailed: true },
      { competition: "liga-portugal", kickoff: "20:30", detailed: true },
      { competition: "liga-portugal", kickoff: "20:30", detailed: true },
      { competition: "liga-portugal-2", kickoff: "11:00", detailed: true },
      { competition: "liga-portugal-2", kickoff: "15:30", detailed: true },
      { competition: "liga-portugal-2", kickoff: "18:00", detailed: true },
      ...Array.from({ length: 4 }, () => ({ competition: "liga-3", kickoff: "15:00", detailed: false })),
      { competition: "premier-league", kickoff: "12:30", detailed: false },
      ...Array.from({ length: 5 }, () => ({ competition: "premier-league", kickoff: "15:00", detailed: false })),
      { competition: "premier-league", kickoff: "17:30", detailed: false },
      { competition: "laliga", kickoff: "13:00", detailed: false },
      { competition: "laliga", kickoff: "15:15", detailed: false },
      { competition: "laliga", kickoff: "17:30", detailed: false },
      { competition: "laliga", kickoff: "20:00", detailed: false },
      { competition: "serie-a", kickoff: "14:00", detailed: false },
      { competition: "serie-a", kickoff: "17:00", detailed: false },
      { competition: "serie-a", kickoff: "19:45", detailed: false },
      ...Array.from({ length: 5 }, () => ({ competition: "bundesliga", kickoff: "14:30", detailed: false })),
      { competition: "bundesliga", kickoff: "17:30", detailed: false },
      { competition: "ligue-1", kickoff: "16:00", detailed: false },
      { competition: "ligue-1", kickoff: "18:00", detailed: false },
      { competition: "ligue-1", kickoff: "20:00", detailed: false },
      ...Array.from({ length: 4 }, () => ({ competition: "eredivisie", kickoff: "18:45", detailed: false })),
      ...Array.from({ length: 10 }, () => ({ competition: "championship", kickoff: "15:00", detailed: false })),
    ],
  },
];
