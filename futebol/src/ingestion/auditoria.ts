import { COMPETITION_CATALOG, type CompetitionCatalogEntry } from "@/config/competicoes";
import { dayKey } from "@/domain/time";
import type { CoverageLevel, SourceId } from "@/domain/types";
import { normalizeForSearch } from "@/lib/text";
import { FOOTBALL_DATA_BASE_URL, FOOTBALL_DATA_FREE_MIN_INTERVAL_MS } from "@/providers/football-data-org/provider";
import { mapMatch as fdMapMatch, mapStandings as fdMapStandings } from "@/providers/football-data-org/map";
import { fdCompetitionListSchema, fdMatchListSchema, fdStandingsResponseSchema, type FdMatch } from "@/providers/football-data-org/schemas";
import { HIGHLIGHTLY_BASE_URL } from "@/providers/highlightly/provider";
import { isKnownEventType, mapEvents as hlMapEvents, mapLineups as hlMapLineups, mapMatch as hlMapMatch, mapStandings as hlMapStandings, parseScoreString } from "@/providers/highlightly/map";
import {
  hlEventListSchema,
  hlLeagueListSchema,
  hlLineupsSchema,
  hlMatchDetailSchema,
  hlMatchListSchema,
  hlStandingsSchema,
  type HlEvent,
  type HlMatch,
} from "@/providers/highlightly/schemas";
import { BudgetExhaustedError, CircuitOpenError, HttpClient, type FetchLike, type RequestBudget } from "@/providers/http";
import { ProviderError } from "@/providers/types";
import { combineFeatures, coverageLevel, emptyFeatures, type FeatureMap } from "./cobertura";

/**
 * Auditoria de cobertura (secção 3.2): consulta os fornecedores com jogos reais e diz,
 * por competição, o que existe de facto. Gasta poucos pedidos e respeita os limites:
 * football-data.org a 1 pedido por 6,5 s; Highlightly com teto configurável (100 por dia no Basic).
 *
 * As respostas em bruto vão para uma cache local (.auditoria/, fora do Git): servem para
 * repetir a análise sem gastar quota e nunca se publicam (termos dos fornecedores).
 */

export type FindingResult = "confirmado" | "refutado" | "inconclusivo";

export interface Finding {
  id: string;
  question: string;
  result: FindingResult;
  evidence: string;
}

export interface SourceAudit {
  source: SourceId;
  providerCompetitionId: string | null;
  providerName: string | null;
  season: string | null;
  seasonNote: string | null;
  features: FeatureMap;
  sampleMatchIds: string[];
  notes: string[];
}

export interface CompetitionAudit {
  slug: string;
  name: string;
  expected: CoverageLevel;
  sources: SourceAudit[];
  combined: FeatureMap;
  level: CoverageLevel | null;
  levelReason: string;
}

export interface ShapeReport {
  source: SourceId;
  endpoint: string;
  missingExpected: string[];
  extraTopLevel: string[];
}

export interface ProviderSummary {
  source: SourceId;
  status: "auditado" | "sem_chave" | "falhou";
  note: string;
  requests: number;
  cached: number;
  quotaHeaders: Record<string, string> | null;
  planMessage: string | null;
}

export interface UnmatchedCompetition {
  source: SourceId;
  id: string;
  name: string;
  area: string | null;
}

export interface AuditReport {
  generatedAt: string;
  mode: "real" | "sem_chaves";
  providers: ProviderSummary[];
  competitions: CompetitionAudit[];
  findings: Finding[];
  shapes: ShapeReport[];
  unmatched: UnmatchedCompetition[];
}

export interface RawCache {
  get(source: SourceId, key: string): Promise<unknown>;
  put(source: SourceId, key: string, json: unknown): Promise<void>;
}

export interface AuditOptions {
  now: Date;
  footballDataKey?: string;
  highlightlyKey?: string;
  /** Teto de pedidos por fornecedor nesta execução. */
  maxRequests?: { "football-data.org"?: number; highlightly?: number };
  /** Limitar a football-data.org a estes códigos (ex.: ["PPL"]). */
  fdCodes?: string[];
  /** Auditar também duas competições internacionais na Highlightly (gasta ~8 pedidos). */
  hlInternational?: boolean;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  cache?: RawCache;
  log?: (message: string) => void;
  catalog?: CompetitionCatalogEntry[];
}

// ————————————————————————————————————————————————————————————————
// Utilitários sobre JSON em bruto
// ————————————————————————————————————————————————————————————————

type Json = unknown;

export function pick(value: Json, path: string): Json {
  let cur: Json = value;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, Json>)[part];
  }
  return cur;
}

/** Caminhos de campos presentes (arrays como «[]»), para comparar com o que os adaptadores esperam. */
export function keyPaths(value: Json, prefix = "", depth = 0, out = new Set<string>()): Set<string> {
  if (depth > 8) return out;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 5)) keyPaths(item, `${prefix}[]`, depth + 1, out);
  } else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, Json>)) {
      const p = prefix ? `${prefix}.${k}` : k;
      out.add(p);
      keyPaths(v, p, depth + 1, out);
    }
  }
  return out;
}

export function shapeDiff(source: SourceId, endpoint: string, sample: Json, expected: readonly string[]): ShapeReport {
  const paths = keyPaths(sample);
  const missingExpected = expected.filter((p) => !paths.has(p));
  const expectedTop = new Set(expected.map((p) => p.split(".")[0]));
  const extraTopLevel = [...paths].filter((p) => !p.includes(".") && !p.includes("[]") && !expectedTop.has(p)).sort();
  return { source, endpoint, missingExpected, extraTopLevel };
}

/** Procura chaves com conteúdo (array ou objeto não vazio, ou valor não nulo) cujo nome bate no padrão. */
export function findKeys(value: Json, pattern: RegExp, depth = 0, found: string[] = [], prefix = ""): string[] {
  if (depth > 8 || found.length > 20) return found;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 5)) findKeys(item, pattern, depth + 1, found, `${prefix}[]`);
  } else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, Json>)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (pattern.test(k) && hasContent(v) && !found.includes(p)) found.push(p);
      findKeys(v, pattern, depth + 1, found, p);
    }
  }
  return found;
}

export function hasContent(v: Json): boolean {
  if (v === null || v === undefined || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v as object).length > 0;
  return true;
}

function arrayAt(value: Json, path: string): Json[] {
  const v = path ? pick(value, path) : value;
  return Array.isArray(v) ? v : [];
}

// ————————————————————————————————————————————————————————————————
// Pedidos com teto, cache e erros tratados como dados
// ————————————————————————————————————————————————————————————————

type Fetched = { ok: true; json: Json; cached: boolean } | { ok: false; status: number | null; reason: string };

export function cacheKey(path: string, query: Record<string, string | number | undefined>): string {
  const q = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return q ? `${path}?${q}` : path;
}

class AuditRequester {
  used = 0;
  cached = 0;
  quotaHeaders: Record<string, string> | null = null;
  private readonly http: HttpClient;

  constructor(
    readonly source: SourceId,
    baseUrl: string,
    headers: Record<string, string>,
    minIntervalMs: number,
    private readonly cap: number,
    private readonly options: AuditOptions,
  ) {
    const budget: RequestBudget = {
      reserve: async () => {
        if (this.used >= this.cap) return false;
        this.used += 1;
        return true;
      },
      record: async (usage) => {
        if (Object.keys(usage.quotaHeaders).length) this.quotaHeaders = usage.quotaHeaders;
      },
    };
    this.http = new HttpClient({ source, baseUrl, headers, budget, minIntervalMs, maxRetries: 1, fetch: options.fetch, sleep: options.sleep });
  }

  remaining(): number {
    return this.cap - this.used;
  }

  async get(path: string, query: Record<string, string | number | undefined> = {}): Promise<Fetched> {
    const key = cacheKey(path, query);
    const hit = await this.options.cache?.get(this.source, key);
    if (hit !== undefined) {
      this.cached += 1;
      return { ok: true, json: hit, cached: true };
    }
    if (this.used >= this.cap) return { ok: false, status: null, reason: "limite de pedidos da auditoria atingido" };
    try {
      const res = await this.http.get(path, query, "audit");
      await this.options.cache?.put(this.source, key, res.json);
      this.options.log?.(`  ${this.source} ${key} → ${res.status}`);
      return { ok: true, json: res.json, cached: false };
    } catch (error) {
      if (error instanceof ProviderError) {
        this.options.log?.(`  ${this.source} ${key} → ${error.status ?? "erro de rede"}`);
        return { ok: false, status: error.status, reason: error.message };
      }
      if (error instanceof BudgetExhaustedError || error instanceof CircuitOpenError) {
        return { ok: false, status: null, reason: error.message };
      }
      throw error;
    }
  }
}

const failureStatus = (f: { status: number | null }) => (f.status === 403 ? ("bloqueado" as const) : ("nao_testado" as const));

// ————————————————————————————————————————————————————————————————
// Campos que os adaptadores esperam (para detetar diferenças com respostas reais)
// ————————————————————————————————————————————————————————————————

const FD_MATCH_EXPECTED = [
  "id",
  "utcDate",
  "status",
  "matchday",
  "stage",
  "group",
  "lastUpdated",
  "homeTeam",
  "homeTeam.id",
  "homeTeam.name",
  "homeTeam.shortName",
  "homeTeam.tla",
  "awayTeam.id",
  "score",
  "score.winner",
  "score.duration",
  "score.fullTime",
  "score.fullTime.home",
  "score.fullTime.away",
  "score.halfTime",
];
const FD_STANDINGS_EXPECTED = [
  "standings",
  "standings[].type",
  "standings[].stage",
  "standings[].group",
  "standings[].table",
  "standings[].table[].position",
  "standings[].table[].team.id",
  "standings[].table[].playedGames",
  "standings[].table[].form",
  "standings[].table[].won",
  "standings[].table[].draw",
  "standings[].table[].lost",
  "standings[].table[].points",
  "standings[].table[].goalsFor",
  "standings[].table[].goalsAgainst",
  "standings[].table[].goalDifference",
];
const HL_MATCH_EXPECTED = [
  "id",
  "date",
  "round",
  "homeTeam.id",
  "homeTeam.name",
  "awayTeam.id",
  "awayTeam.name",
  "league.id",
  "league.name",
  "league.season",
  "state.description",
  "state.clock",
  "state.score.current",
  "state.score.penalties",
];
const HL_EVENT_EXPECTED = ["team.id", "time", "type", "player", "playerId", "assist", "assistingPlayerId", "substituted"];
const HL_LINEUP_EXPECTED = ["homeTeam.formation", "homeTeam.initialLineup", "homeTeam.substitutes", "awayTeam.initialLineup"];
const HL_STANDINGS_EXPECTED = [
  "groups",
  "groups[].name",
  "groups[].standings",
  "groups[].standings[].position",
  "groups[].standings[].points",
  "groups[].standings[].team.id",
  "groups[].standings[].total.games",
  "groups[].standings[].total.wins",
  "groups[].standings[].total.draws",
  "groups[].standings[].total.loses",
  "groups[].standings[].total.scoredGoals",
  "groups[].standings[].total.receivedGoals",
];
const HL_LEAGUE_EXPECTED = ["id", "name", "country.code", "seasons"];

// ————————————————————————————————————————————————————————————————
// Correspondência de nomes (Highlightly não tem códigos estáveis como «PPL»)
// ————————————————————————————————————————————————————————————————

/**
 * Pontuação de correspondência entre o nome de uma liga e uma pista do catálogo:
 * 100 se igual; 50–90 se todas as palavras da pista estão no nome e o nome não tem
 * números que a pista não tenha («Liga Portugal 2» não serve para «liga portugal»).
 */
export function nameMatchScore(name: string, hint: string): number {
  const n = normalizeForSearch(name);
  const h = normalizeForSearch(hint);
  if (!n || !h) return 0;
  if (n === h) return 100;
  const nTokens = n.split(" ");
  const hTokens = h.split(" ");
  if (!hTokens.every((t) => nTokens.includes(t))) return 0;
  const nNums = nTokens.filter((t) => /^\d+$/.test(t));
  if (!nNums.every((t) => hTokens.includes(t))) return 0;
  return 50 + Math.round((hTokens.length / nTokens.length) * 40);
}

export interface LeagueCandidate {
  id: string;
  name: string;
  countryCode: string | null;
  seasons: string[];
}

export interface LeagueAssignment {
  slug: string;
  league: LeagueCandidate;
  score: number;
  alternatives: LeagueCandidate[];
}

/** Atribui ligas a entradas do catálogo, das correspondências mais fortes para as mais fracas. */
export function assignLeagues(entries: readonly CompetitionCatalogEntry[], leagues: readonly LeagueCandidate[]): LeagueAssignment[] {
  const pairs: { slug: string; league: LeagueCandidate; score: number }[] = [];
  for (const entry of entries) {
    if (!entry.hl) continue;
    for (const league of leagues) {
      if (entry.hl.countryCode && league.countryCode && entry.hl.countryCode !== league.countryCode) continue;
      const score = Math.max(0, ...entry.hl.names.map((h) => nameMatchScore(league.name, h)));
      if (score > 0) pairs.push({ slug: entry.slug, league, score });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.league.name.localeCompare(b.league.name));
  const taken = new Set<string>();
  const out = new Map<string, LeagueAssignment>();
  for (const pair of pairs) {
    const existing = out.get(pair.slug);
    if (existing) {
      if (pair.score === existing.score && !taken.has(pair.league.id)) existing.alternatives.push(pair.league);
      continue;
    }
    if (taken.has(pair.league.id)) continue;
    taken.add(pair.league.id);
    out.set(pair.slug, { slug: pair.slug, league: pair.league, score: pair.score, alternatives: [] });
  }
  return [...out.values()];
}

function latestSeason(seasons: readonly string[]): string | null {
  const nums = seasons.map((s) => Number(String(s).slice(0, 4))).filter(Number.isFinite);
  if (!nums.length) return null;
  return String(Math.max(...nums));
}

function seasonsFromRaw(raw: Json): string[] {
  const list = pick(raw, "seasons");
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => (typeof s === "number" || typeof s === "string" ? String(s) : s && typeof s === "object" && "season" in s ? String((s as { season: unknown }).season) : null))
    .filter((s): s is string => s !== null);
}

// ————————————————————————————————————————————————————————————————
// Verificações de pressupostos
// ————————————————————————————————————————————————————————————————

/** Resultado de uma equipa num jogo terminado da football-data.org (V/E/D na convenção W/D/L). */
function fdResultFor(match: FdMatch, teamId: number): "W" | "D" | "L" | null {
  const ft = match.score.fullTime;
  if (!ft || ft.home === null || ft.away === null) return null;
  const isHome = match.homeTeam.id === teamId;
  if (!isHome && match.awayTeam.id !== teamId) return null;
  if (match.score.winner === "DRAW") return "D";
  if (match.score.winner === "HOME_TEAM") return isHome ? "W" : "L";
  if (match.score.winner === "AWAY_TEAM") return isHome ? "L" : "W";
  return null;
}

export function checkFdFormOrder(form: string, teamId: number, matches: readonly FdMatch[]): Finding | null {
  const letters = form.replace(/[^WDL]/gi, "").toUpperCase().split("");
  if (letters.length < 3) return null;
  const finished = matches
    .filter((m) => m.status === "FINISHED" && (m.homeTeam.id === teamId || m.awayTeam.id === teamId))
    .sort((a, b) => b.utcDate.localeCompare(a.utcDate));
  const newestFirst = finished.slice(0, letters.length).map((m) => fdResultFor(m, teamId));
  if (newestFirst.length < letters.length || newestFirst.some((r) => r === null)) return null;
  const nf = newestFirst.join("");
  const lf = letters.join("");
  const of = [...newestFirst].reverse().join("");
  const question = "A forma («form») da classificação da football-data.org vem do jogo mais recente para o mais antigo?";
  if (nf === lf && of !== lf) return { id: "fd-forma-ordem", question, result: "confirmado", evidence: `form «${form}» = últimos jogos do mais recente para o mais antigo (${nf}).` };
  if (of === lf && nf !== lf) return { id: "fd-forma-ordem", question, result: "refutado", evidence: `form «${form}» está do mais antigo para o mais recente (${of}). Mudar FORM_NEWEST_FIRST para false.` };
  if (nf === lf) return null; // sequência simétrica: não decide
  return { id: "fd-forma-ordem", question, result: "inconclusivo", evidence: `form «${form}» não coincide com os jogos (${nf}); pode haver jogos fora da lista.` };
}

export function checkFdShootout(matches: readonly FdMatch[]): Finding | null {
  const m = matches.find((x) => x.score.duration === "PENALTY_SHOOTOUT" && x.status === "FINISHED" && x.score.penalties && x.score.regularTime);
  if (!m || !m.score.penalties || !m.score.regularTime) return null;
  const rt = m.score.regularTime;
  const et = m.score.extraTime ?? { home: 0, away: 0 };
  const pen = m.score.penalties;
  const ft = m.score.fullTime ?? { home: null, away: null };
  const sum = (a: number | null, b: number | null, c: number | null) => (a ?? 0) + (b ?? 0) + (c ?? 0);
  const includes = ft.home === sum(rt.home, et.home, pen.home) && ft.away === sum(rt.away, et.away, pen.away);
  const excludes = ft.home === sum(rt.home, et.home, 0) && ft.away === sum(rt.away, et.away, 0);
  const question = "Na football-data.org, «fullTime» inclui os golos do desempate por penáltis?";
  const ev = `jogo ${m.id}: fullTime ${ft.home}–${ft.away}, regularTime ${rt.home}–${rt.away}, extraTime ${et.home ?? 0}–${et.away ?? 0}, penalties ${pen.home}–${pen.away}.`;
  if (includes && !excludes) return { id: "fd-penaltis-fulltime", question, result: "confirmado", evidence: ev };
  if (excludes && !includes) return { id: "fd-penaltis-fulltime", question, result: "refutado", evidence: `${ev} Rever mapScore.` };
  return { id: "fd-penaltis-fulltime", question, result: "inconclusivo", evidence: ev };
}

/** Decide se, num autogolo, a Highlightly indica a equipa do jogador (true) ou a equipa beneficiada (false). */
export function checkHlOwnGoal(match: HlMatch, events: readonly HlEvent[]): Finding | null {
  const final = parseScoreString(match.state?.score?.current ?? null);
  if (!final || !events.some((e) => normalizeForSearch(e.type) === "own goal")) return null;
  const homeId = String(match.homeTeam.id);
  const goalTypes = new Set(["goal", "penalty"]);
  const tally = (ownGoalIsPlayerTeam: boolean) => {
    let home = 0;
    let away = 0;
    for (const e of events) {
      const type = normalizeForSearch(e.type);
      const isHomeTeam = String(e.team?.id ?? "") === homeId;
      let delta = 0;
      let toHome = isHomeTeam;
      if (goalTypes.has(type)) delta = 1;
      else if (type === "own goal") {
        delta = 1;
        toHome = ownGoalIsPlayerTeam ? !isHomeTeam : isHomeTeam;
      } else if (type.startsWith("var goal cancelled")) delta = -1;
      if (toHome) home += delta;
      else away += delta;
    }
    return { home, away };
  };
  const a = tally(true);
  const b = tally(false);
  const okA = a.home === final.home && a.away === final.away;
  const okB = b.home === final.home && b.away === final.away;
  const question = "Num autogolo, a Highlightly indica a equipa do jogador que o marcou?";
  const ev = `jogo ${match.id}: resultado ${final.home}–${final.away}; contagem com «equipa do jogador» ${a.home}–${a.away}, com «equipa beneficiada» ${b.home}–${b.away}.`;
  if (okA && !okB) return { id: "hl-autogolo-equipa", question, result: "confirmado", evidence: ev };
  if (okB && !okA) return { id: "hl-autogolo-equipa", question, result: "refutado", evidence: `${ev} Mudar OWN_GOAL_TEAM_IS_PLAYER_TEAM para false.` };
  return { id: "hl-autogolo-equipa", question, result: "inconclusivo", evidence: ev };
}

/** Num jogo decidido nos penáltis, «state.score.current» inclui os penáltis? */
export function checkHlShootout(match: HlMatch, events: readonly HlEvent[]): Finding | null {
  const desc = normalizeForSearch(match.state?.description ?? "");
  if (desc !== "finished after penalties") return null;
  const current = parseScoreString(match.state?.score?.current ?? null);
  const pens = parseScoreString(match.state?.score?.penalties ?? null);
  if (!current || !pens) return null;
  const goals = hlMapEvents(events, String(match.homeTeam.id), String(match.awayTeam.id)).filter(
    (e) => !e.cancelled && (e.type === "goal" || e.type === "own_goal" || e.type === "penalty_goal"),
  );
  const home = goals.filter((g) => g.side === "home").length;
  const away = goals.filter((g) => g.side === "away").length;
  const question = "Na Highlightly, «state.score.current» inclui os golos do desempate por penáltis?";
  const ev = `jogo ${match.id}: current ${current.home}–${current.away}, penalties ${pens.home}–${pens.away}, golos nos eventos ${home}–${away}.`;
  if (current.home === home && current.away === away) return { id: "hl-penaltis-current", question, result: "refutado", evidence: `${ev} O mapeamento atual (sem penáltis) está certo.` };
  if (current.home === home + pens.home && current.away === away + pens.away) {
    return { id: "hl-penaltis-current", question, result: "confirmado", evidence: `${ev} Subtrair os penáltis em mapMatch.` };
  }
  return { id: "hl-penaltis-current", question, result: "inconclusivo", evidence: ev };
}

// ————————————————————————————————————————————————————————————————
// football-data.org
// ————————————————————————————————————————————————————————————————

interface Ctx {
  options: AuditOptions;
  catalog: CompetitionCatalogEntry[];
  audits: Map<string, SourceAudit[]>;
  findings: Map<string, Finding>;
  shapes: ShapeReport[];
  unmatched: UnmatchedCompetition[];
  log: (message: string) => void;
}

function addAudit(ctx: Ctx, slug: string, audit: SourceAudit) {
  const list = ctx.audits.get(slug) ?? [];
  list.push(audit);
  ctx.audits.set(slug, list);
}

function addFinding(ctx: Ctx, finding: Finding | null) {
  if (!finding) return;
  const prev = ctx.findings.get(finding.id);
  // Uma confirmação ou refutação vale mais do que um «inconclusivo».
  if (!prev || prev.result === "inconclusivo") ctx.findings.set(finding.id, finding);
}

function minutesAgo(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.round((now.getTime() - t) / 60_000) : null;
}

async function auditFootballData(ctx: Ctx, req: AuditRequester): Promise<ProviderSummary> {
  const now = ctx.options.now;
  const comps = await req.get("competitions");
  if (!comps.ok) {
    return { source: req.source, status: "falhou", note: `Lista de competições falhou: ${comps.reason}`, requests: req.used, cached: req.cached, quotaHeaders: req.quotaHeaders, planMessage: null };
  }
  const firstComp = arrayAt(comps.json, "competitions")[0];
  if (firstComp) ctx.shapes.push(shapeDiff(req.source, "competitions → competitions[0]", firstComp, ["id", "name", "code", "type", "area.name", "area.code", "currentSeason.startDate", "currentSeason.currentMatchday"]));
  const parsed = fdCompetitionListSchema.safeParse(comps.json);
  const list = parsed.success ? parsed.data.competitions : [];
  const catalogCodes = new Set(ctx.catalog.map((c) => c.fdCode).filter(Boolean));
  for (const c of list) {
    if (c.code && !catalogCodes.has(c.code)) ctx.unmatched.push({ source: req.source, id: String(c.id), name: c.name, area: c.area?.name ?? null });
  }

  const entries = ctx.catalog.filter((e) => e.fdCode && (!ctx.options.fdCodes || ctx.options.fdCodes.includes(e.fdCode)));
  // Liga Portugal primeiro: se o teto for atingido, a competição prioritária já ficou auditada.
  entries.sort((a, b) => Number(b.slug === "liga-portugal") - Number(a.slug === "liga-portugal"));
  for (const entry of entries) {
    const comp = list.find((c) => c.code === entry.fdCode);
    const features = emptyFeatures();
    const audit: SourceAudit = {
      source: req.source,
      providerCompetitionId: comp ? String(comp.id) : null,
      providerName: comp?.name ?? null,
      season: null,
      seasonNote: null,
      features,
      sampleMatchIds: [],
      notes: [],
    };
    addAudit(ctx, entry.slug, audit);
    if (!comp) {
      for (const f of Object.keys(features) as (keyof FeatureMap)[]) features[f] = { status: "nao", evidence: `«${entry.fdCode}» não aparece na lista de competições desta conta.` };
      continue;
    }
    ctx.log(`football-data.org: ${entry.name} (${comp.code})`);
    const startYear = comp.currentSeason?.startDate?.slice(0, 4) ?? null;
    audit.season = startYear ? `${startYear}/${String(Number(startYear) + 1).slice(2)}` : null;
    audit.seasonNote = "época atual do fornecedor";

    // 1) Jogos da época (calendário, resultados, ao vivo).
    const matchesRes = await req.get(`competitions/${comp.code}/matches`, startYear ? { season: startYear } : {});
    let seasonMatches: FdMatch[] = [];
    if (!matchesRes.ok) {
      const st = failureStatus(matchesRes);
      features.calendario = { status: st, evidence: matchesRes.reason };
      features.resultados = { status: st, evidence: matchesRes.reason };
    } else {
      const sample = arrayAt(matchesRes.json, "matches")[0];
      if (sample) ctx.shapes.push(shapeDiff(req.source, "competitions/{code}/matches → matches[0]", sample, FD_MATCH_EXPECTED));
      const pm = fdMatchListSchema.safeParse(matchesRes.json);
      if (!pm.success) {
        audit.notes.push(`O adaptador não aceitou a lista de jogos: ${pm.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
      } else {
        seasonMatches = pm.data.matches;
        const mapped = seasonMatches.map((m) => fdMapMatch(m)).filter(Boolean);
        if (mapped.length < seasonMatches.length) audit.notes.push(`${seasonMatches.length - mapped.length} jogos sem equipas definidas (eliminatórias por sortear).`);
      }
      const total = seasonMatches.length;
      const finished = seasonMatches.filter((m) => m.status === "FINISHED");
      const upcoming = seasonMatches.filter((m) => m.status === "SCHEDULED" || m.status === "TIMED");
      const live = seasonMatches.filter((m) => m.status === "IN_PLAY" || m.status === "PAUSED");
      features.calendario = total ? { status: "sim", evidence: `${total} jogos na época, ${upcoming.length} por jogar.` } : { status: "nao", evidence: "Lista de jogos vazia." };
      const withScore = finished.filter((m) => m.score.fullTime?.home != null);
      features.resultados = withScore.length
        ? { status: "sim", evidence: `${withScore.length} jogos terminados com resultado.` }
        : { status: finished.length ? "parcial" : "nao_testado", evidence: finished.length ? "Jogos terminados sem resultado." : "Ainda não há jogos terminados." };
      if (live.length) {
        const m = live[0] as FdMatch;
        const age = minutesAgo(m.lastUpdated, now);
        features.aoVivo = { status: "com_atraso", evidence: `Jogo ${m.id} em ${m.status}; lastUpdated há ${age ?? "?"} min.` };
      } else {
        features.aoVivo = { status: "com_atraso", evidence: "Documentado: no plano gratuito os resultados chegam com atraso. Nenhum jogo a decorrer durante a auditoria." };
      }
      addFinding(ctx, checkFdShootout(seasonMatches));
    }

    // 2) Classificação.
    if (comp.type !== "CUP") {
      const st = await req.get(`competitions/${comp.code}/standings`, startYear ? { season: startYear } : {});
      if (!st.ok) {
        features.classificacao = { status: failureStatus(st), evidence: st.reason };
      } else {
        const firstBlock = arrayAt(st.json, "standings")[0];
        if (firstBlock) ctx.shapes.push(shapeDiff(req.source, "competitions/{code}/standings", st.json, FD_STANDINGS_EXPECTED));
        const ps = fdStandingsResponseSchema.safeParse(st.json);
        if (!ps.success) {
          audit.notes.push(`O adaptador não aceitou a classificação: ${ps.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
          features.classificacao = { status: "parcial", evidence: "Resposta recebida, mas com forma diferente da esperada." };
        } else {
          const tables = fdMapStandings(ps.data, String(comp.id));
          const total = tables.filter((t) => t.type === "total");
          const rows = total.reduce((n, t) => n + t.rows.length, 0);
          features.classificacao = rows ? { status: "sim", evidence: `${total.length} tabela(s) gerais, ${rows} linhas; também casa/fora: ${tables.some((t) => t.type === "home") ? "sim" : "não"}.` } : { status: "nao", evidence: "Classificação vazia." };
          // Procura a primeira equipa cuja sequência decide a ordem (ex.: «W,W,W» não decide).
          const totalTable = ps.data.standings.find((s) => s.type === "TOTAL")?.table ?? [];
          for (const row of totalTable.slice(0, 8)) {
            if (!row.form || row.team.id === null) continue;
            const finding = checkFdFormOrder(row.form, row.team.id, seasonMatches);
            addFinding(ctx, finding);
            if (finding && finding.result !== "inconclusivo") break;
          }
        }
      }
    } else {
      features.classificacao = { status: "nao", evidence: "Taça a eliminar: sem classificação." };
    }

    // 3) Detalhe de um jogo terminado com golos (eventos, onzes, estatísticas).
    const finishedWithGoals = seasonMatches
      .filter((m) => m.status === "FINISHED" && (m.score.fullTime?.home ?? 0) + (m.score.fullTime?.away ?? 0) > 0)
      .sort((a, b) => b.utcDate.localeCompare(a.utcDate));
    const sampleMatch = finishedWithGoals[0];
    if (sampleMatch) {
      audit.sampleMatchIds.push(String(sampleMatch.id));
      const d = await req.get(`matches/${sampleMatch.id}`);
      if (!d.ok) {
        const st = failureStatus(d);
        for (const f of ["eventos", "onzes", "estatisticasEquipa"] as const) features[f] = { status: st, evidence: d.reason };
      } else {
        const root = pick(d.json, "match") ?? d.json;
        ctx.shapes.push(shapeDiff(req.source, "matches/{id}", root, FD_MATCH_EXPECTED));
        const goals = arrayAt(root, "goals");
        const bookings = arrayAt(root, "bookings");
        features.eventos = goals.length
          ? { status: "sim", evidence: `${goals.length} golos e ${bookings.length} cartões no jogo ${sampleMatch.id}.` }
          : { status: "nao", evidence: `Jogo ${sampleMatch.id} com golos, mas sem lista de marcadores na resposta.` };
        const lineup = arrayAt(root, "homeTeam.lineup");
        features.onzes = lineup.length ? { status: "sim", evidence: `${lineup.length} titulares da equipa da casa.` } : { status: "nao", evidence: "Sem onzes na resposta." };
        const stats = pick(root, "homeTeam.statistics");
        features.estatisticasEquipa = hasContent(stats) ? { status: "sim", evidence: `Campos: ${Object.keys(stats as object).slice(0, 8).join(", ")}…` } : { status: "nao", evidence: "Sem estatísticas na resposta." };
        const xg = findKeys(root, /^(xg|expectedgoals|expected_goals)$/i);
        features.xg = xg.length ? { status: "sim", evidence: `Campos: ${xg.join(", ")}` } : { status: "nao", evidence: "Nenhum campo de xG na resposta." };
        const shots = findKeys(root, /coordinat|shotmap|^shots$/i);
        features.remates = shots.length ? { status: "parcial", evidence: `Campos a analisar: ${shots.join(", ")}` } : { status: "nao", evidence: "Nenhum campo de coordenadas de remates." };
      }
    }
    features.estatisticasJogador = { status: "nao_testado", evidence: "Sem endpoint de estatísticas de jogador por jogo na documentação lida da API v4." };
    features.lesoes = { status: "nao_testado", evidence: "Sem endpoint de lesões na documentação lida da API v4." };
  }

  // 4) Épocas anteriores no plano gratuito (pedido único, na Liga Portugal se existir).
  const ppl = list.find((c) => c.code === "PPL") ?? list[0];
  const start = Number(ppl?.currentSeason?.startDate?.slice(0, 4));
  if (ppl && Number.isFinite(start)) {
    const prev = await req.get(`competitions/${ppl.code}/standings`, { season: String(start - 1) });
    addFinding(ctx, {
      id: "fd-epocas-anteriores",
      question: "O plano da football-data.org dá acesso à época anterior?",
      result: prev.ok ? "confirmado" : prev.status === 403 ? "refutado" : "inconclusivo",
      evidence: prev.ok ? `Classificação de ${start - 1}/${String(start).slice(2)} de ${ppl.code} acessível.` : `Pedido da época ${start - 1}: ${prev.reason}`,
    });
  }
  addFinding(ctx, {
    id: "fd-cabecalhos-quota",
    question: "Que cabeçalhos de limite envia a football-data.org?",
    result: req.quotaHeaders ? "confirmado" : "inconclusivo",
    evidence: req.quotaHeaders ? Object.entries(req.quotaHeaders).map(([k, v]) => `${k}: ${v}`).join("; ") : "Nenhum cabeçalho de limite visto (ou respostas vindas da cache).",
  });
  return { source: req.source, status: "auditado", note: `${list.length} competições acessíveis com esta chave.`, requests: req.used, cached: req.cached, quotaHeaders: req.quotaHeaders, planMessage: null };
}

// ————————————————————————————————————————————————————————————————
// Highlightly
// ————————————————————————————————————————————————————————————————

const HL_FINISHED = new Set(["finished", "finished after extra time", "finished after penalties"]);
const HL_LIVE = new Set(["first half", "half time", "second half", "extra time", "break time", "penalties", "in progress"]);

function hlState(m: HlMatch): string {
  return normalizeForSearch(m.state?.description ?? "");
}

async function auditHighlightly(ctx: Ctx, req: AuditRequester): Promise<ProviderSummary> {
  const now = ctx.options.now;
  let planMessage: string | null = null;
  const notePlan = (json: Json) => {
    const msg = pick(json, "plan.message");
    if (typeof msg === "string" && msg) planMessage = msg;
  };

  // 1) Ligas portuguesas (o catálogo PT é a prioridade da quota).
  const leagues: LeagueCandidate[] = [];
  for (let offset = 0; offset < 300; offset += 100) {
    const res = await req.get("leagues", { countryCode: "PT", limit: 100, offset });
    if (!res.ok) {
      if (offset === 0) return { source: req.source, status: "falhou", note: `Lista de ligas falhou: ${res.reason}`, requests: req.used, cached: req.cached, quotaHeaders: req.quotaHeaders, planMessage };
      break;
    }
    notePlan(res.json);
    const data = arrayAt(res.json, "data");
    if (offset === 0 && data[0]) ctx.shapes.push(shapeDiff(req.source, "leagues → data[0]", data[0], HL_LEAGUE_EXPECTED));
    const parsed = hlLeagueListSchema.safeParse(res.json);
    if (parsed.success) {
      for (const l of parsed.data.data) {
        const raw = data.find((d) => String(pick(d, "id")) === String(l.id));
        leagues.push({ id: String(l.id), name: l.name, countryCode: (pick(raw, "country.code") as string | undefined) ?? "PT", seasons: seasonsFromRaw(raw) });
      }
    }
    const total = Number(pick(res.json, "pagination.totalCount") ?? data.length);
    if (offset + 100 >= total || data.length === 0) break;
  }

  const ptEntries = ctx.catalog.filter((e) => e.area === "PT" && e.hl);
  let assignments = assignLeagues(ptEntries, leagues);

  // 2) Competições internacionais de referência (opcional).
  if (ctx.options.hlInternational) {
    const intl = ctx.catalog.filter((e) => e.slug === "liga-dos-campeoes" || e.slug === "premier-league");
    const intlLeagues: LeagueCandidate[] = [];
    for (const entry of intl) {
      const res = await req.get("leagues", { leagueName: entry.hl?.names[0], countryCode: entry.hl?.countryCode ?? undefined, limit: 20, offset: 0 });
      if (!res.ok) continue;
      const parsed = hlLeagueListSchema.safeParse(res.json);
      if (!parsed.success) continue;
      for (const l of parsed.data.data) {
        const raw = arrayAt(res.json, "data").find((d) => String(pick(d, "id")) === String(l.id));
        intlLeagues.push({ id: String(l.id), name: l.name, countryCode: (pick(raw, "country.code") as string | undefined) ?? null, seasons: seasonsFromRaw(raw) });
      }
    }
    assignments = assignments.concat(assignLeagues(intl, intlLeagues));
  }

  const assigned = new Set(assignments.map((a) => a.league.id));
  for (const l of leagues) if (!assigned.has(l.id)) ctx.unmatched.push({ source: req.source, id: l.id, name: l.name, area: l.countryCode });

  // Ordem do catálogo: Liga Portugal primeiro (regra da quota).
  const order = new Map(ctx.catalog.map((c, i) => [c.slug, i]));
  assignments.sort((a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99));
  const deep = new Set(["liga-portugal", "liga-portugal-2"]);

  for (const a of assignments) {
    const entry = ctx.catalog.find((c) => c.slug === a.slug) as CompetitionCatalogEntry;
    const features = emptyFeatures();
    const season = latestSeason(a.league.seasons);
    const audit: SourceAudit = {
      source: req.source,
      providerCompetitionId: a.league.id,
      providerName: a.league.name,
      season,
      seasonNote: season ? "época mais recente listada pelo fornecedor" : "o fornecedor não listou épocas",
      features,
      sampleMatchIds: [],
      notes: a.alternatives.length ? [`Outras ligas com a mesma correspondência (possíveis séries): ${a.alternatives.map((x) => `${x.name} (${x.id})`).join(", ")}`] : [],
    };
    addAudit(ctx, a.slug, audit);
    if (req.remaining() <= 0) {
      audit.notes.push("Limite de pedidos da auditoria atingido antes desta competição.");
      continue;
    }
    ctx.log(`Highlightly: ${entry.name} → ${a.league.name} (${a.league.id}), época ${season ?? "?"}`);

    const list = await req.get("matches", { leagueId: a.league.id, season: season ?? undefined, limit: 100, offset: 0 });
    let matches: HlMatch[] = [];
    if (!list.ok) {
      const st = failureStatus(list);
      features.calendario = { status: st, evidence: list.reason };
      features.resultados = { status: st, evidence: list.reason };
      continue;
    }
    notePlan(list.json);
    const first = arrayAt(list.json, "data")[0];
    if (first) ctx.shapes.push(shapeDiff(req.source, "matches?leagueId → data[0]", first, HL_MATCH_EXPECTED));
    const pl = hlMatchListSchema.safeParse(list.json);
    if (!pl.success) {
      audit.notes.push(`O adaptador não aceitou a lista de jogos: ${pl.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    } else {
      matches = pl.data.data;
    }
    const totalCount = Number(pick(list.json, "pagination.totalCount") ?? matches.length);
    const finished = matches.filter((m) => HL_FINISHED.has(hlState(m)));
    const upcoming = matches.filter((m) => hlState(m) === "not started" || hlState(m) === "to be announced");
    features.calendario = matches.length ? { status: "sim", evidence: `${totalCount} jogos na época (${matches.length} na 1.ª página), ${upcoming.length} por jogar nessa página.` } : { status: "nao", evidence: "Sem jogos para esta liga e época." };
    const withScore = finished.filter((m) => parseScoreString(m.state?.score?.current ?? null));
    features.resultados = withScore.length
      ? { status: "sim", evidence: `${withScore.length} jogos terminados com resultado na 1.ª página.` }
      : { status: finished.length ? "parcial" : "nao_testado", evidence: finished.length ? "Terminados sem resultado." : "Sem jogos terminados na 1.ª página." };
    if (matches.length && matches.every((m) => hlMapMatch(m) === null)) audit.notes.push("O adaptador rejeitou todos os jogos (liga ou equipas em falta).");
    const sampleDate = matches.find((m) => m.date)?.date;
    if (sampleDate) {
      addFinding(ctx, { id: "hl-data-formato", question: "Em que formato vem a data dos jogos da Highlightly?", result: "confirmado", evidence: `Exemplo: «${sampleDate}».` });
    }
    if (season && matches.length) {
      const months = matches.map((m) => (m.date ? m.date.slice(0, 7) : null)).filter((x): x is string => !!x).sort();
      addFinding(ctx, {
        id: "hl-epoca-formato",
        question: "O que significa o número da época na Highlightly (ex.: 2026 = 2026/27)?",
        result: "inconclusivo",
        evidence: `${entry.name}: época «${season}» com jogos de ${months[0]} a ${months[months.length - 1]} (1.ª página).`,
      });
    }

    // Jogo de amostra: o terminado mais recente, de preferência com golos.
    const sorted = [...finished].sort((x, y) => String(y.date ?? "").localeCompare(String(x.date ?? "")));
    const sample = sorted.find((m) => {
      const s = parseScoreString(m.state?.score?.current ?? null);
      return s ? s.home + s.away > 0 : false;
    }) ?? sorted[0];
    if (sample && req.remaining() > 0) {
      const id = String(sample.id);
      audit.sampleMatchIds.push(id);
      const det = await req.get(`matches/${id}`);
      if (!det.ok) {
        const st = failureStatus(det);
        for (const f of ["eventos", "estatisticasEquipa"] as const) features[f] = { status: st, evidence: det.reason };
      } else {
        const pd = hlMatchDetailSchema.safeParse(det.json);
        const raw = Array.isArray(det.json) ? det.json[0] : det.json;
        ctx.shapes.push(shapeDiff(req.source, "matches/{id}", raw, [...HL_MATCH_EXPECTED, "events", "statistics", "venue", "referee"]));
        const detail = pd.success ? (Array.isArray(pd.data) ? pd.data[0] : pd.data) : null;
        if (!pd.success) audit.notes.push(`O adaptador não aceitou o detalhe: ${pd.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
        const evs = hlEventListSchema.safeParse(pick(raw, "events"));
        const events = evs.success ? evs.data : [];
        if (events.length) {
          ctx.shapes.push(shapeDiff(req.source, "matches/{id} → events[0]", events[0], HL_EVENT_EXPECTED));
          const mapped = hlMapEvents(events, String(sample.homeTeam.id), String(sample.awayTeam.id));
          const goals = mapped.filter((e) => e.type === "goal" || e.type === "own_goal" || e.type === "penalty_goal").length;
          const cards = mapped.filter((e) => e.type === "yellow_card" || e.type === "red_card" || e.type === "second_yellow").length;
          features.eventos = { status: "sim", evidence: `${events.length} eventos no jogo ${id} (${goals} golos, ${cards} cartões).` };
          const unknownTypes = [...new Set(events.map((e) => e.type))].filter((t) => !isKnownEventType(t));
          if (unknownTypes.length) audit.notes.push(`Tipos de evento sem correspondência: ${unknownTypes.join(", ")}`);
          if (detail) {
            addFinding(ctx, checkHlOwnGoal(detail, events));
            addFinding(ctx, checkHlShootout(detail, events));
          }
        } else {
          features.eventos = { status: "nao", evidence: `Jogo ${id} com golos, mas sem eventos no detalhe.` };
        }
        const stats = pick(raw, "statistics");
        if (hasContent(stats)) {
          const keys = [...keyPaths(stats)].slice(0, 12).join(", ");
          features.estatisticasEquipa = { status: "sim", evidence: `Bloco «statistics» presente (campos: ${keys}…). Mapear depois de analisar a forma.` };
          const playerish = findKeys(stats, /player|rating/i);
          features.estatisticasJogador = playerish.length ? { status: "parcial", evidence: `Campos com jogadores: ${playerish.join(", ")}` } : { status: "nao_testado", evidence: "Sem estatísticas por jogador no detalhe; falta confirmar o endpoint de jogadores." };
        } else {
          features.estatisticasEquipa = { status: "nao", evidence: `Sem bloco de estatísticas no jogo ${id}.` };
        }
        const xg = findKeys(raw, /^(xg|expectedgoals|expected goals|expected_goals)$/i);
        const xgInStats = typeof stats === "object" && JSON.stringify(stats ?? "").match(/expected goals|xg/i);
        features.xg = xg.length || xgInStats ? { status: "parcial", evidence: `xG encontrado (${xg.join(", ") || "em statistics"}); confirmar em mais jogos.` } : { status: "nao", evidence: "Sem xG no detalhe." };
        const shots = findKeys(raw, /coordinat|shotmap/i);
        features.remates = shots.length ? { status: "parcial", evidence: `Campos a analisar: ${shots.join(", ")}` } : { status: "nao", evidence: "Sem coordenadas de remates no detalhe." };
        const venue = pick(raw, "venue");
        const referee = pick(raw, "referee");
        audit.notes.push(`Estádio no detalhe: ${hasContent(venue) ? "sim" : "não"}; árbitro: ${hasContent(referee) ? "sim" : "não"}.`);
      }

      if (deep.has(a.slug) && req.remaining() > 0) {
        const lu = await req.get(`lineups/${id}`);
        if (!lu.ok) {
          features.onzes = { status: failureStatus(lu), evidence: lu.reason };
        } else {
          ctx.shapes.push(shapeDiff(req.source, "lineups/{id}", lu.json, HL_LINEUP_EXPECTED));
          const pl2 = hlLineupsSchema.safeParse(lu.json);
          const mapped = pl2.success ? hlMapLineups(pl2.data) : [];
          const starters = mapped[0]?.starters.length ?? 0;
          features.onzes = starters
            ? { status: "sim", evidence: `${starters} titulares da equipa da casa, formação ${mapped[0]?.formation ?? "?"} (jogo já terminado).` }
            : { status: "nao", evidence: pl2.success ? "Resposta sem titulares." : "Resposta com forma inesperada." };
          addFinding(ctx, {
            id: "hl-onzes-depois",
            question: "Os onzes da Highlightly continuam disponíveis depois do jogo?",
            result: starters ? "confirmado" : "inconclusivo",
            evidence: `Jogo terminado ${id}: ${starters} titulares devolvidos.`,
          });
        }
      }
    }

    if (entry.type === "league" || entry.type === "league_cup") {
      if (season && req.remaining() > 0) {
        const st = await req.get("standings", { leagueId: a.league.id, season });
        if (!st.ok) {
          features.classificacao = { status: failureStatus(st), evidence: st.reason };
        } else {
          ctx.shapes.push(shapeDiff(req.source, "standings", st.json, HL_STANDINGS_EXPECTED));
          const ps = hlStandingsSchema.safeParse(st.json);
          const tables = ps.success ? hlMapStandings(ps.data, a.league.id, season) : [];
          const rows = tables.reduce((n, t) => n + t.rows.length, 0);
          features.classificacao = rows ? { status: "sim", evidence: `${tables.length} grupo(s), ${rows} linhas.` } : { status: ps.success ? "nao" : "parcial", evidence: ps.success ? "Classificação vazia." : "Forma inesperada." };
        }
      }
    } else {
      features.classificacao = { status: "nao", evidence: "Taça a eliminar: sem classificação." };
    }
    features.lesoes = { status: "nao_testado", evidence: "Endpoint de lesões não confirmado na documentação lida." };
    if (!["sim", "parcial"].includes(features.aoVivo.status)) {
      features.aoVivo = { status: "nao_testado", evidence: "Sem jogo a decorrer desta competição durante a auditoria." };
    }
  }

  // 3) Ao vivo: jogos de hoje em Portugal (um só pedido para todas as competições).
  if (req.remaining() > 0) {
    const today = dayKey(now, "Europe/Lisbon");
    const res = await req.get("matches", { date: today, countryCode: "PT", timezone: "Europe/Lisbon", limit: 100, offset: 0 });
    if (res.ok) {
      notePlan(res.json);
      const pl = hlMatchListSchema.safeParse(res.json);
      const live = pl.success ? pl.data.data.filter((m) => HL_LIVE.has(hlState(m))) : [];
      for (const m of live) {
        const a = assignments.find((x) => x.league.id === String(m.league?.id ?? ""));
        const audit = a ? ctx.audits.get(a.slug)?.find((s) => s.source === req.source) : undefined;
        if (audit) audit.features.aoVivo = { status: "sim", evidence: `Jogo ${m.id} em «${m.state?.description}», minuto ${m.state?.clock ?? "?"}, ${m.state?.score?.current ?? "sem resultado"}.` };
      }
      addFinding(ctx, {
        id: "hl-ao-vivo-hoje",
        question: "Havia jogos portugueses a decorrer durante a auditoria para testar o ao vivo?",
        result: live.length ? "confirmado" : "inconclusivo",
        evidence: live.length ? `${live.length} jogo(s) a decorrer.` : `Nenhum jogo a decorrer em ${today} à hora da auditoria; repetir num dia de jogos.`,
      });
      const target = live[0];
      if (target && req.remaining() > 0) {
        const ev = await req.get(`events/${target.id}`);
        if (ev.ok) {
          const pe = hlEventListSchema.safeParse(ev.json);
          addFinding(ctx, {
            id: "hl-eventos-ao-vivo",
            question: "O endpoint /events devolve eventos de um jogo a decorrer?",
            result: pe.success && pe.data.length ? "confirmado" : "inconclusivo",
            evidence: `Jogo ${target.id}: ${pe.success ? pe.data.length : "?"} eventos.`,
          });
        }
      }
    }
  }

  if (planMessage) {
    addFinding(ctx, { id: "hl-plano-escondidos", question: "O plano gratuito da Highlightly esconde resultados?", result: "confirmado", evidence: `Mensagem do fornecedor: «${planMessage}».` });
  }
  addFinding(ctx, {
    id: "hl-cabecalhos-quota",
    question: "Que cabeçalhos de limite envia a Highlightly?",
    result: req.quotaHeaders ? "confirmado" : "inconclusivo",
    evidence: req.quotaHeaders ? Object.entries(req.quotaHeaders).map(([k, v]) => `${k}: ${v}`).join("; ") : "Nenhum cabeçalho de limite visto (ou respostas vindas da cache).",
  });
  return {
    source: req.source,
    status: "auditado",
    note: `${leagues.length} ligas portuguesas listadas; ${assignments.length} associadas ao catálogo.`,
    requests: req.used,
    cached: req.cached,
    quotaHeaders: req.quotaHeaders,
    planMessage,
  };
}

// ————————————————————————————————————————————————————————————————
// Execução
// ————————————————————————————————————————————————————————————————

export async function runCoverageAudit(options: AuditOptions): Promise<AuditReport> {
  const catalog = options.catalog ?? COMPETITION_CATALOG;
  const ctx: Ctx = {
    options,
    catalog,
    audits: new Map(),
    findings: new Map(),
    shapes: [],
    unmatched: [],
    log: options.log ?? (() => {}),
  };
  const providers: ProviderSummary[] = [];

  if (options.footballDataKey) {
    const req = new AuditRequester(
      "football-data.org",
      FOOTBALL_DATA_BASE_URL,
      { "X-Auth-Token": options.footballDataKey, Accept: "application/json" },
      FOOTBALL_DATA_FREE_MIN_INTERVAL_MS,
      options.maxRequests?.["football-data.org"] ?? 60,
      options,
    );
    providers.push(await auditFootballData(ctx, req));
  } else {
    providers.push({ source: "football-data.org", status: "sem_chave", note: "FOOTBALL_DATA_API_KEY não definida.", requests: 0, cached: 0, quotaHeaders: null, planMessage: null });
  }

  if (options.highlightlyKey) {
    const req = new AuditRequester(
      "highlightly",
      HIGHLIGHTLY_BASE_URL,
      { "x-rapidapi-key": options.highlightlyKey, Accept: "application/json" },
      1_000,
      options.maxRequests?.highlightly ?? 40,
      options,
    );
    providers.push(await auditHighlightly(ctx, req));
  } else {
    providers.push({ source: "highlightly", status: "sem_chave", note: "HIGHLIGHTLY_API_KEY não definida.", requests: 0, cached: 0, quotaHeaders: null, planMessage: null });
  }

  const competitions: CompetitionAudit[] = catalog.map((entry) => {
    const sources = ctx.audits.get(entry.slug) ?? [];
    const combined = combineFeatures(sources.map((s) => s.features));
    const decision = sources.length ? coverageLevel(combined, entry.type) : { level: null, reason: "Não auditada (sem fonte ou sem chave)." };
    return { slug: entry.slug, name: entry.name, expected: entry.expectedCoverage, sources, combined, level: decision.level, levelReason: decision.reason };
  });

  return {
    generatedAt: options.now.toISOString(),
    mode: options.footballDataKey || options.highlightlyKey ? "real" : "sem_chaves",
    providers,
    competitions,
    findings: [...ctx.findings.values()],
    shapes: ctx.shapes,
    unmatched: ctx.unmatched,
  };
}
