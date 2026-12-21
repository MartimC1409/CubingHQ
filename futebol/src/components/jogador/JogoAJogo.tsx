import Link from "next/link";
import { Rating } from "@/components/Rating";
import type { Appearance } from "@/domain/epoca";
import { dayKey, formatShortDate } from "@/domain/time";
import type { FormResult } from "@/domain/types";

const RESULT_STYLE: Record<FormResult, { className: string; label: string }> = {
  V: { className: "bg-vitoria", label: "Vitória" },
  E: { className: "bg-empate", label: "Empate" },
  D: { className: "bg-derrota", label: "Derrota" },
};

function resultOf(a: Appearance): FormResult | null {
  if (!a.score) return null;
  const own = a.side === "home" ? a.score.home : a.score.away;
  const other = a.side === "home" ? a.score.away : a.score.home;
  return own > other ? "V" : own < other ? "D" : "E";
}

/** Histórico jogo a jogo (mais recente primeiro). */
export function JogoAJogo({ appearances, timeZone }: { appearances: Appearance[]; timeZone: string }) {
  if (appearances.length === 0) return <p className="text-sm text-texto-2">Sem jogos com estatísticas.</p>;
  return (
    <div className="relative overflow-x-auto rounded-lg border border-linha bg-superficie">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Jogos do jogador, do mais recente para o mais antigo</caption>
        <thead className="text-xs text-texto-2">
          <tr className="border-b border-linha">
            <th scope="col" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-medium">
              Jogo
            </th>
            <th scope="col" className="px-2 py-2 text-center font-medium" title="Minutos">
              Min.
            </th>
            <th scope="col" className="px-2 py-2 text-center font-medium" title="Golos">
              G
            </th>
            <th scope="col" className="px-2 py-2 text-center font-medium" title="Assistências">
              A
            </th>
            <th scope="col" className="px-2 py-2 text-center font-medium">
              Rating
            </th>
          </tr>
        </thead>
        <tbody>
          {appearances.map((a) => {
            const result = resultOf(a);
            const score = a.score ? `${a.score.home}–${a.score.away}` : "–";
            return (
              <tr key={a.match.id} className="border-b border-linha last:border-b-0">
                <th scope="row" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-normal">
                  <Link href={`/jogo/${a.match.slug}`} className="flex min-h-9 items-center gap-2 hover:underline">
                    {result ? (
                      <span role="img" aria-label={RESULT_STYLE[result].label} className={`${RESULT_STYLE[result].className} inline-flex size-5 shrink-0 items-center justify-center rounded text-[11px] font-bold text-white`}>
                        {result}
                      </span>
                    ) : null}
                    <span className="min-w-0">
                      <span className="block truncate">
                        {a.side === "home" ? "vs" : "em"} {a.opponent.shortName} <span className="tabular-nums text-texto-2">{score}</span>
                      </span>
                      <span className="block truncate text-xs text-texto-2">
                        {a.match.kickoff ? formatShortDate(dayKey(a.match.kickoff, timeZone)) : "Sem data"} · {a.match.competition.shortName}
                        {a.started === false ? " · suplente" : ""}
                      </span>
                    </span>
                  </Link>
                </th>
                <td className="px-2 py-2 text-center tabular-nums">{a.stats.minutes ?? "–"}</td>
                <td className="px-2 py-2 text-center tabular-nums">{a.stats.goals ?? "–"}</td>
                <td className="px-2 py-2 text-center tabular-nums">{a.stats.assists ?? "–"}</td>
                <td className="px-2 py-2 text-center">
                  <Rating rating={a.rating} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
