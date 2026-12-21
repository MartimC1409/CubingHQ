import { formatDecimal } from "./formato";
import { percentage, savePercentage, statValue, type SeasonLine, type SeasonSummary } from "./epoca";
import type { PositionGroup } from "./types";

/**
 * Características (secção 6.2): percentis 0–100 face a jogadores da mesma posição,
 * competição e época, com valores por 90 minutos ou taxas.
 *
 * - Só entra no grupo quem tem pelo menos 450 minutos nessa competição.
 * - Sem 20 jogadores no grupo, não há percentis: explicamos porquê em vez de desenhar.
 * - Percentil por posição média («mid-rank»): (abaixo + metade dos empatados) / n.
 * - Pontos fortes (≥ 80) e fracos (≤ 20) saem de regras e mostram o número que os justifica.
 */

export const CHARACTERISTICS_MIN_MINUTES = 450;
export const CHARACTERISTICS_MIN_GROUP = 20;
export const STRENGTH_PERCENTILE = 80;
export const WEAKNESS_PERCENTILE = 20;

export interface MetricDef {
  id: string;
  label: string;
  unit: "por90" | "pct";
  /** Menos é melhor (ex.: golos sofridos). */
  inverted?: boolean;
  value: (s: SeasonSummary) => number | null;
}

export interface AxisDef {
  id: string;
  label: string;
  metrics: MetricDef[];
}

const p90 = (key: Parameters<typeof statValue>[1]) => (s: SeasonSummary) => statValue(s, key, "90");

export const OUTFIELD_AXES: AxisDef[] = [
  {
    id: "finalizacao",
    label: "Finalização",
    metrics: [
      { id: "golos90", label: "Golos", unit: "por90", value: p90("goals") },
      { id: "remates_baliza90", label: "Remates à baliza", unit: "por90", value: p90("shots_on_target") },
      { id: "conversao", label: "Taxa de conversão", unit: "pct", value: (s) => percentage(s, "goals", "shots_total") },
    ],
  },
  {
    id: "criacao",
    label: "Criação",
    metrics: [
      { id: "assistencias90", label: "Assistências", unit: "por90", value: p90("assists") },
      { id: "passes_decisivos90", label: "Passes para remate", unit: "por90", value: p90("key_passes") },
    ],
  },
  {
    id: "passe",
    label: "Passe",
    metrics: [
      { id: "passes_certos90", label: "Passes certos", unit: "por90", value: p90("passes_accurate") },
      { id: "precisao_passe", label: "Precisão de passe", unit: "pct", value: (s) => percentage(s, "passes_accurate", "passes_total") },
    ],
  },
  {
    id: "drible",
    label: "Drible",
    metrics: [
      { id: "dribles90", label: "Dribles conseguidos", unit: "por90", value: p90("dribbles_success") },
      { id: "sucesso_drible", label: "Sucesso no drible", unit: "pct", value: (s) => percentage(s, "dribbles_success", "dribbles_attempted") },
    ],
  },
  {
    id: "defesa",
    label: "Defesa",
    metrics: [
      { id: "desarmes90", label: "Desarmes", unit: "por90", value: p90("tackles") },
      { id: "intercecoes90", label: "Interceções", unit: "por90", value: p90("interceptions") },
      { id: "bloqueios90", label: "Bloqueios", unit: "por90", value: p90("blocks") },
    ],
  },
  {
    id: "duelos",
    label: "Duelos",
    metrics: [
      { id: "duelos90", label: "Duelos ganhos", unit: "por90", value: p90("duels_won") },
      { id: "sucesso_duelos", label: "Duelos ganhos (%)", unit: "pct", value: (s) => percentage(s, "duels_won", "duels_total") },
    ],
  },
];

export const GOALKEEPER_AXES: AxisDef[] = [
  { id: "defesas", label: "Defesas", metrics: [{ id: "defesas90", label: "Defesas", unit: "por90", value: p90("saves") }] },
  { id: "eficacia", label: "Eficácia", metrics: [{ id: "pct_defesas", label: "Percentagem de defesas", unit: "pct", value: savePercentage }] },
  {
    id: "golos_sofridos",
    label: "Golos sofridos",
    metrics: [{ id: "sofridos90", label: "Golos sofridos", unit: "por90", inverted: true, value: p90("goals_conceded") }],
  },
  {
    id: "sem_sofrer",
    label: "Jogos sem sofrer",
    metrics: [
      {
        id: "pct_sem_sofrer",
        label: "Jogos sem sofrer golos",
        unit: "pct",
        value: (s) => (s.cleanSheets === null || s.appearances === 0 ? null : (s.cleanSheets / s.appearances) * 100),
      },
    ],
  },
  {
    id: "distribuicao",
    label: "Distribuição",
    metrics: [
      { id: "precisao_passe_gr", label: "Precisão de passe", unit: "pct", value: (s) => percentage(s, "passes_accurate", "passes_total") },
      { id: "passes_certos90_gr", label: "Passes certos", unit: "por90", value: p90("passes_accurate") },
    ],
  },
];

export function axesFor(position: PositionGroup): AxisDef[] {
  return position === "G" ? GOALKEEPER_AXES : OUTFIELD_AXES;
}

export const POSITION_PLURAL: Record<PositionGroup, string> = { G: "guarda-redes", D: "defesas", M: "médios", A: "avançados" };

/** Percentil «mid-rank» de `value` num conjunto (que o inclui), 0–100 inteiro. */
export function midrankPercentile(value: number, values: number[], inverted = false): number {
  let below = 0;
  let equal = 0;
  for (const v of values) {
    if (v === value) equal += 1;
    else if (inverted ? v > value : v < value) below += 1;
  }
  return Math.round(((below + equal / 2) / values.length) * 100);
}

export interface MetricResult {
  id: string;
  label: string;
  unit: MetricDef["unit"];
  inverted: boolean;
  value: number | null;
  percentile: number | null;
  /** Jogadores do grupo com este valor conhecido. */
  sample: number;
}

export interface AxisResult {
  id: string;
  label: string;
  /** Média dos percentis das métricas conhecidas; null se nenhuma o for. */
  percentile: number | null;
  metrics: MetricResult[];
}

export interface Highlight {
  axis: string;
  metric: MetricResult;
  text: string;
}

export type CharacteristicsUnavailable = "posicao" | "minutos" | "grupo" | "dados";

export interface CharacteristicsContext {
  position: PositionGroup | null;
  minutes: number | null;
  /** Jogadores da mesma posição com minutos suficientes (inclui o próprio, se tiver). */
  groupSize: number;
  minMinutes: number;
  minGroup: number;
  /** Data do jogo mais recente do grupo (os percentis valem até aí). */
  asOf: string | null;
}

export type CharacteristicsResult =
  | ({ status: "ok"; axes: AxisResult[]; strengths: Highlight[]; weaknesses: Highlight[] } & CharacteristicsContext)
  | ({ status: "indisponivel"; reason: CharacteristicsUnavailable; message: string } & CharacteristicsContext);

export function formatMetricValue(metric: Pick<MetricResult, "unit" | "value">): string {
  if (metric.value === null) return "–";
  return metric.unit === "pct" ? `${formatDecimal(metric.value, 0)}%` : `${formatDecimal(metric.value, 2)} por 90 min`;
}

function unavailableMessage(reason: CharacteristicsUnavailable, ctx: CharacteristicsContext): string {
  switch (reason) {
    case "posicao":
      return "Sem posição conhecida não há com quem comparar.";
    case "minutos":
      return `Precisa de pelo menos ${ctx.minMinutes} minutos nesta competição para a comparação ser justa. Tem ${ctx.minutes ?? 0}.`;
    case "grupo": {
      const who = ctx.position ? POSITION_PLURAL[ctx.position] : "jogadores";
      const count = ctx.groupSize === 0 ? "não há" : `só há ${ctx.groupSize}`;
      return `Nesta competição ${count} ${who} com ${ctx.minMinutes} minutos ou mais. São precisos pelo menos ${ctx.minGroup} para os percentis terem significado.`;
    }
    case "dados":
      return "A fonte não dá estatísticas suficientes desta competição para calcular as características.";
  }
}

/**
 * Características de um jogador numa competição e época.
 * `group` são as linhas de todos os jogadores dessa competição e época (o próprio incluído).
 */
export function characteristics(
  target: SeasonLine,
  group: SeasonLine[],
  options: { minMinutes?: number; minGroup?: number } = {},
): CharacteristicsResult {
  const minMinutes = options.minMinutes ?? CHARACTERISTICS_MIN_MINUTES;
  const minGroup = options.minGroup ?? CHARACTERISTICS_MIN_GROUP;
  const position = target.position;
  const eligible = position
    ? group.filter((l) => l.position === position && (l.summary.minutes ?? 0) >= minMinutes)
    : [];
  const asOf = eligible.map((l) => l.summary.lastMatchAt).filter((d): d is string => d !== null).sort().at(-1) ?? null;
  const ctx: CharacteristicsContext = { position, minutes: target.summary.minutes, groupSize: eligible.length, minMinutes, minGroup, asOf };
  const fail = (reason: CharacteristicsUnavailable): CharacteristicsResult => ({ status: "indisponivel", reason, message: unavailableMessage(reason, ctx), ...ctx });

  if (!position) return fail("posicao");
  if ((target.summary.minutes ?? 0) < minMinutes) return fail("minutos");
  if (eligible.length < minGroup) return fail("grupo");

  const axes: AxisResult[] = axesFor(position).map((axis) => {
    const metrics = axis.metrics.map((m): MetricResult => {
      const values = eligible.map((l) => m.value(l.summary)).filter((v): v is number => v !== null && Number.isFinite(v));
      const value = m.value(target.summary);
      const usable = values.length >= minGroup && value !== null && Number.isFinite(value);
      return {
        id: m.id,
        label: m.label,
        unit: m.unit,
        inverted: Boolean(m.inverted),
        value: value !== null && Number.isFinite(value) ? value : null,
        percentile: usable ? midrankPercentile(value, values, m.inverted) : null,
        sample: values.length,
      };
    });
    const known = metrics.map((m) => m.percentile).filter((p): p is number => p !== null);
    return {
      id: axis.id,
      label: axis.label,
      percentile: known.length > 0 ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null,
      metrics,
    };
  });
  if (axes.filter((a) => a.percentile !== null).length < 3) return fail("dados");

  const plural = POSITION_PLURAL[position];
  const highlight = (axis: AxisResult, metric: MetricResult): Highlight => ({
    axis: axis.label,
    metric,
    text: `${metric.label}: ${formatMetricValue(metric)} — percentil ${metric.percentile} entre ${metric.sample} ${plural}`,
  });
  const all = axes.flatMap((axis) => axis.metrics.filter((m) => m.percentile !== null).map((m) => ({ axis, m })));
  const strengths = all
    .filter(({ m }) => m.percentile! >= STRENGTH_PERCENTILE)
    .sort((a, b) => b.m.percentile! - a.m.percentile!)
    .slice(0, 3)
    .map(({ axis, m }) => highlight(axis, m));
  const weaknesses = all
    .filter(({ m }) => m.percentile! <= WEAKNESS_PERCENTILE)
    .sort((a, b) => a.m.percentile! - b.m.percentile!)
    .slice(0, 3)
    .map(({ axis, m }) => highlight(axis, m));

  return { status: "ok", axes, strengths, weaknesses, ...ctx };
}
