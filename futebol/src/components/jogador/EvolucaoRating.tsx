import Link from "next/link";
import { formatDecimal, ratingLevel } from "@/domain/formato";

export interface RatingPoint {
  value: number;
  /** Rótulo curto por baixo (ex.: sigla do adversário). */
  label: string;
  /** Descrição completa (data, adversário, competição). */
  description: string;
  href: string;
}

/**
 * Rating nos últimos jogos: barras de 0 a 10 (base em zero, sem exagerar diferenças),
 * com a cor da escala de rating e o número por baixo de cada barra.
 */
export function EvolucaoRating({ points, kindLabel }: { points: RatingPoint[]; kindLabel: string }) {
  if (points.length === 0) return null;
  return (
    <figure className="space-y-2">
      <ol className="flex items-end gap-1" aria-label={`Rating nos últimos ${points.length} jogos (${kindLabel}), do mais antigo para o mais recente`}>
        {points.map((p, i) => (
          <li key={`${p.href}-${i}`} className="min-w-0 flex-1">
            <Link href={p.href} className="group flex flex-col items-center gap-1 rounded focus-visible:outline-2" aria-label={`${formatDecimal(p.value)} — ${p.description}`}>
              <span className="flex h-24 w-full items-end justify-center">
                <span
                  className={`rating-${ratingLevel(p.value)} block w-full max-w-8 rounded-t group-hover:opacity-80`}
                  style={{ height: `${(p.value / 10) * 100}%` }}
                />
              </span>
              <span className="text-xs font-semibold tabular-nums">{formatDecimal(p.value)}</span>
              <span className="w-full truncate text-center text-[11px] text-texto-2">{p.label}</span>
            </Link>
          </li>
        ))}
      </ol>
      <figcaption className="text-xs text-texto-2">Escala de 0 a 10 · {kindLabel}</figcaption>
    </figure>
  );
}
