import type { TeamPositionHistory } from "@/data/tipos";

const W = 360;
const H = 170;
const PAD = { left: 28, right: 30, top: 14, bottom: 26 };

/**
 * Posição por jornada: linha com o 1.º lugar em cima. Uma só série (sem legenda);
 * a última posição tem rótulo e cada ponto tem a sua descrição. A lista por baixo é a vista em texto.
 */
export function EvolucaoPosicao({ history }: { history: TeamPositionHistory }) {
  const { points, teams } = history;
  const first = points[0]!.matchday;
  const last = points.at(-1)!.matchday;
  const x = (day: number) => PAD.left + (last === first ? 0 : ((day - first) / (last - first)) * (W - PAD.left - PAD.right));
  const y = (pos: number) => PAD.top + (teams <= 1 ? 0 : ((pos - 1) / (teams - 1)) * (H - PAD.top - PAD.bottom));
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.matchday).toFixed(1)},${y(p.position).toFixed(1)}`).join(" ");
  const ticks = [...new Set([1, Math.ceil(teams / 2), teams])];
  const dayTicks = points.length <= 12 ? points.map((p) => p.matchday) : points.filter((_, i) => i % 2 === 0).map((p) => p.matchday);
  const end = points.at(-1)!;
  return (
    <figure className="rounded-lg border border-linha bg-superficie p-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Posição por jornada em ${history.competition.name}: ${points.map((p) => `jornada ${p.matchday}, ${p.position}.º`).join("; ")}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--linha)" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--texto-2)">
              {t}.º
            </text>
          </g>
        ))}
        {dayTicks.map((d) => (
          <text key={d} x={x(d)} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--texto-2)">
            J{d}
          </text>
        ))}
        <path d={path} fill="none" stroke="var(--dado)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p) => (
          <g key={p.matchday}>
            <circle cx={x(p.matchday)} cy={y(p.position)} r={4} fill="var(--dado)" stroke="var(--superficie)" strokeWidth={2} />
            <circle cx={x(p.matchday)} cy={y(p.position)} r={12} fill="transparent">
              <title>{`Jornada ${p.matchday}: ${p.position}.º lugar`}</title>
            </circle>
          </g>
        ))}
        <text x={x(end.matchday) + 8} y={y(end.position) + 4} fontSize={12} fontWeight={600} fill="var(--texto)">
          {end.position}.º
        </text>
      </svg>
      <figcaption className="mt-1 text-xs text-texto-2">
        Recalculada no fim de cada jornada com os resultados dessa altura. {teams} equipas.
        {history.genericRules ? " Desempate por critérios gerais (confronto direto, diferença de golos, golos marcados): a posição oficial pode diferir em caso de empate." : null}
      </figcaption>
    </figure>
  );
}
