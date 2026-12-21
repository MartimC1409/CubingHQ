import { formatDecimal } from "@/domain/formato";

export interface RadarSeries {
  label: string;
  /** Percentis 0–100 por eixo; null = sem dados nesse eixo. */
  values: (number | null)[];
  /** Cor da série (variável CSS). */
  color: string;
}

const CX = 190;
const CY = 150;
const R = 100;

/** Parte um rótulo longo em linhas de até `max` caracteres (por palavras), para não sair do desenho. */
export function wrapLabel(label: string, max = 12): string[] {
  const lines: string[] = [];
  for (const word of label.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function point(i: number, n: number, value: number): [number, number] {
  const angle = (-90 + (360 / n) * i) * (Math.PI / 180);
  return [CX + Math.cos(angle) * R * (value / 100), CY + Math.sin(angle) * R * (value / 100)];
}

/**
 * Radar de percentis (0–100). Anéis em 25, 50 (mediana, mais marcado), 75 e 100.
 * Eixo sem dados: não se desenha o vértice (nunca vale zero) e o rótulo diz «sem dados».
 * A tabela de percentis ao lado é a vista em tabela deste gráfico.
 */
export function Radar({ axes, series, title, showValues = series.length === 1 }: { axes: string[]; series: RadarSeries[]; title: string; showValues?: boolean }) {
  const n = axes.length;
  const ring = (pct: number) => axes.map((_, i) => point(i, n, pct).join(",")).join(" ");
  const summary = series
    .map((s) => `${s.label}: ${axes.map((a, i) => `${a} ${s.values[i] === null ? "sem dados" : `percentil ${s.values[i]}`}`).join(", ")}`)
    .join(". ");
  return (
    <svg viewBox="-10 0 400 300" role="img" aria-label={`${title}. ${summary}.`} className="mx-auto h-auto w-full max-w-[400px]">
      {[25, 50, 75, 100].map((pct) => (
        <polygon key={pct} points={ring(pct)} fill="none" stroke={pct === 50 ? "var(--linha-forte)" : "var(--linha)"} strokeWidth={1} />
      ))}
      {axes.map((_, i) => {
        const [x, y] = point(i, n, 100);
        return <line key={i} x1={CX} y1={CY} x2={x} y2={y} stroke="var(--linha)" strokeWidth={1} />;
      })}
      {series.map((s) => {
        const known = s.values.map((v, i) => (v === null ? null : point(i, n, Math.max(2, v)))).filter((p): p is [number, number] => p !== null);
        return (
          <g key={s.label}>
            {known.length >= 3 ? (
              <polygon points={known.map((p) => p.join(",")).join(" ")} fill={s.color} fillOpacity={series.length > 1 ? 0.1 : 0.18} stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
            ) : null}
            {s.values.map((v, i) => {
              if (v === null) return null;
              const [x, y] = point(i, n, Math.max(2, v));
              return (
                <g key={i}>
                  <circle cx={x} cy={y} r={4} fill={s.color} stroke="var(--superficie)" strokeWidth={2} />
                  <circle cx={x} cy={y} r={12} fill="transparent">
                    <title>{`${s.label} · ${axes[i]}: percentil ${v}`}</title>
                  </circle>
                </g>
              );
            })}
          </g>
        );
      })}
      {axes.map((label, i) => {
        const angle = (-90 + (360 / n) * i) * (Math.PI / 180);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const x = CX + cos * (R + 14);
        const y = CY + sin * (R + 14);
        const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
        const lines = Math.abs(cos) < 0.2 ? [label] : wrapLabel(label);
        const only = series.length === 1 ? series[0]!.values[i] : undefined;
        const withValue = showValues && only !== undefined;
        const height = (lines.length - 1) * 12 + (withValue ? 14 : 0);
        const dy = sin < -0.5 ? -16 - height : sin > 0.5 ? 12 : -2 - height / 2;
        return (
          <text key={label} x={x} y={y + dy} textAnchor={anchor} fontSize={11} fill="var(--texto-2)">
            {lines.map((line, j) => (
              <tspan key={j} x={x} dy={j === 0 ? 0 : 12}>
                {line}
              </tspan>
            ))}
            {withValue ? (
              <tspan x={x} dy={14} fontSize={12} fontWeight={600} fill="var(--texto)">
                {only === null ? "sem dados" : formatDecimal(only, 0)}
              </tspan>
            ) : null}
          </text>
        );
      })}
    </svg>
  );
}
