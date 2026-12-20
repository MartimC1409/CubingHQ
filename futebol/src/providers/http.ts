import type { SourceId } from "@/domain/types";
import { ProviderError } from "./types";

/**
 * Cliente HTTP dos fornecedores: limite de ritmo, orçamento de pedidos, novas tentativas
 * com espera exponencial e disjuntor. Corre só no servidor (worker de ingestão e scripts).
 * A chave nunca é escrita em registos nem em mensagens de erro.
 */

export type RequestPriority =
  | "live"
  | "lineups"
  | "post_match"
  | "fixtures"
  | "standings"
  | "background"
  | "audit";

export interface UsageRecord {
  source: SourceId;
  path: string;
  status: number | null;
  priority: RequestPriority;
  at: string;
  durationMs: number;
  /** Cabeçalhos de limite e quota que a resposta trouxe (os nomes variam por fornecedor). */
  quotaHeaders: Record<string, string>;
}

export interface RequestBudget {
  /** Reserva um pedido. Falso quando não há quota para esta prioridade. */
  reserve(source: SourceId, priority: RequestPriority): Promise<boolean>;
  record(usage: UsageRecord): Promise<void>;
}

/** Orçamento sem limites, para testes. */
export const UNLIMITED_BUDGET: RequestBudget = {
  async reserve() {
    return true;
  },
  async record() {},
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpClientOptions {
  source: SourceId;
  baseUrl: string;
  headers: Record<string, string>;
  budget: RequestBudget;
  /** Intervalo mínimo entre pedidos (ex.: 6,5 s para 10 pedidos por minuto). */
  minIntervalMs: number;
  timeoutMs?: number;
  maxRetries?: number;
  /** Falhas seguidas que abrem o disjuntor e tempo que fica aberto. */
  breakerThreshold?: number;
  breakerCooldownMs?: number;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface HttpResponse {
  status: number;
  json: unknown;
  headers: Record<string, string>;
}

const QUOTA_HEADER_RE = /(ratelimit|rate-limit|remaining|requests?-?available|requestcounter|quota|retry-after)/i;

export function pickQuotaHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => {
    if (QUOTA_HEADER_RE.test(name)) out[name.toLowerCase()] = value;
  });
  return out;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class BudgetExhaustedError extends Error {
  constructor(
    readonly source: SourceId,
    readonly priority: RequestPriority,
  ) {
    super(`Sem quota em ${source} para pedidos de prioridade «${priority}»`);
    this.name = "BudgetExhaustedError";
  }
}

export class CircuitOpenError extends Error {
  constructor(readonly source: SourceId) {
    super(`Disjuntor aberto para ${source}: demasiadas falhas seguidas`);
    this.name = "CircuitOpenError";
  }
}

export class HttpClient {
  private lastRequestAt = 0;
  private consecutiveFailures = 0;
  private openUntil = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(private readonly options: HttpClientOptions) {
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? (() => Date.now());
  }

  get source(): SourceId {
    return this.options.source;
  }

  /** Pedidos em série: o ritmo por minuto respeita-se mesmo com chamadas em paralelo. */
  get(path: string, query: Record<string, string | number | undefined> = {}, priority: RequestPriority = "background"): Promise<HttpResponse> {
    const run = () => this.execute(path, query, priority);
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private buildUrl(path: string, query: Record<string, string | number | undefined>): string {
    const url = new URL(path.replace(/^\//, ""), this.options.baseUrl.endsWith("/") ? this.options.baseUrl : `${this.options.baseUrl}/`);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
    return url.toString();
  }

  private async execute(path: string, query: Record<string, string | number | undefined>, priority: RequestPriority): Promise<HttpResponse> {
    const { source, budget } = this.options;
    const maxRetries = this.options.maxRetries ?? 3;
    const threshold = this.options.breakerThreshold ?? 5;
    const cooldown = this.options.breakerCooldownMs ?? 5 * 60_000;

    if (this.now() < this.openUntil) throw new CircuitOpenError(source);

    const url = this.buildUrl(path, query);
    const logPath = url.replace(this.options.baseUrl, "");

    for (let attempt = 0; ; attempt++) {
      if (!(await budget.reserve(source, priority))) throw new BudgetExhaustedError(source, priority);

      const wait = this.lastRequestAt + this.options.minIntervalMs - this.now();
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = this.now();

      const started = this.now();
      let status: number | null = null;
      let quotaHeaders: Record<string, string> = {};
      let retryAfterMs: number | null = null;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 15_000);
        let res: Response;
        try {
          res = await this.fetchImpl(url, { headers: this.options.headers, signal: controller.signal });
        } finally {
          clearTimeout(timer);
        }
        status = res.status;
        quotaHeaders = pickQuotaHeaders(res.headers);
        retryAfterMs = parseRetryAfter(res.headers, this.now());

        if (res.ok) {
          const json: unknown = await res.json();
          this.consecutiveFailures = 0;
          await budget.record({ source, path: logPath, status, priority, at: new Date(started).toISOString(), durationMs: this.now() - started, quotaHeaders });
          return { status, json, headers: quotaHeaders };
        }

        const retryable = res.status === 429 || res.status >= 500;
        await budget.record({ source, path: logPath, status, priority, at: new Date(started).toISOString(), durationMs: this.now() - started, quotaHeaders });
        if (!retryable || attempt >= maxRetries) {
          this.registerFailure(threshold, cooldown);
          const body = await safeText(res);
          throw new ProviderError(`${source} respondeu ${res.status} em ${logPath}${body ? `: ${body}` : ""}`, source, res.status, logPath, retryable);
        }
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        await budget.record({ source, path: logPath, status, priority, at: new Date(started).toISOString(), durationMs: this.now() - started, quotaHeaders });
        if (attempt >= maxRetries) {
          this.registerFailure(threshold, cooldown);
          const reason = error instanceof Error ? error.message : String(error);
          throw new ProviderError(`Falha de rede em ${source} ${logPath}: ${reason}`, source, null, logPath, true);
        }
      }
      // Espera exponencial com variação aleatória; respeita o tempo pedido pelo fornecedor.
      const backoff = Math.min(60_000, 1_000 * 2 ** attempt) + Math.floor(Math.random() * 500);
      await this.sleep(Math.max(backoff, retryAfterMs ?? 0));
    }
  }

  private registerFailure(threshold: number, cooldown: number) {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= threshold) {
      this.openUntil = this.now() + cooldown;
      this.consecutiveFailures = 0;
    }
  }
}

function parseRetryAfter(headers: Headers, nowMs: number): number | null {
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return seconds * 1000;
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, date - nowMs);
  }
  // football-data.org: segundos até o contador reiniciar (docs v4, «X-RequestCounter-Reset»).
  const reset = headers.get("x-requestcounter-reset");
  if (reset && Number.isFinite(Number(reset))) return Number(reset) * 1000;
  return null;
}

async function safeText(res: Response): Promise<string> {
  try {
    const text = await res.text();
    return text.slice(0, 300).replace(/\s+/g, " ");
  } catch {
    return "";
  }
}
