import { formatDecimal } from "@/domain/formato";
import type { GoalInterval, TeamRecord, TeamSeasonStats } from "@/domain/equipa";

function ordinal(n: number): string {
  return `${n}.º`;
}

function RegistoCasaFora({ record }: { record: TeamSeasonStats["record"] }) {
  const rows: { label: string; value: (r: TeamRecord) => string }[] = [
    { label: "Jogos", value: (r) => String(r.played) },
    { label: "Vitórias", value: (r) => String(r.won) },
    { label: "Empates", value: (r) => String(r.drawn) },
    { label: "Derrotas", value: (r) => String(r.lost) },
    { label: "Golos marcados por jogo", value: (r) => (r.played ? formatDecimal(r.goalsFor / r.played, 2) : "–") },
    { label: "Golos sofridos por jogo", value: (r) => (r.played ? formatDecimal(r.goalsAgainst / r.played, 2) : "–") },
    { label: "Jogos sem sofrer golos", value: (r) => String(r.cleanSheets) },
    { label: "Jogos sem marcar", value: (r) => String(r.failedToScore) },
  ];
  return (
    <div className="overflow-hidden rounded-lg border border-linha bg-superficie">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Registo em casa e fora</caption>
        <thead className="text-xs text-texto-2">
          <tr className="border-b border-linha">
            <th scope="col" className="px-3 py-2 text-left font-medium">
              <span className="sr-only">Métrica</span>
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Casa
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Fora
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-linha last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {row.label}
              </th>
              <td className="px-3 py-2 text-right tabular-nums">{row.value(record.home)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.value(record.away)}</td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">{row.value(record.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Golos por intervalo de 15 minutos: marcados à direita (cor da equipa de dados), sofridos à esquerda. */
function GolosPorIntervalo({ intervals, matches }: { intervals: GoalInterval[]; matches: number }) {
  const max = Math.max(1, ...intervals.flatMap((i) => [i.scored, i.conceded]));
  return (
    <figure className="rounded-lg border border-linha bg-superficie p-3">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Golos marcados e sofridos por intervalo de 15 minutos</caption>
        <thead className="text-xs text-texto-2">
          <tr>
            <th scope="col" className="w-2/5 pb-1 text-right font-medium">
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="size-2.5 rounded-sm bg-dado-outro" />
                Sofridos
              </span>
            </th>
            <th scope="col" className="px-2 pb-1 text-center font-medium">
              Minutos
            </th>
            <th scope="col" className="w-2/5 pb-1 text-left font-medium">
              <span className="inline-flex items-center gap-1">
                <span aria-hidden="true" className="size-2.5 rounded-sm bg-dado" />
                Marcados
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {intervals.map((i) => (
            <tr key={i.label}>
              <td className="py-1">
                <span className="flex items-center justify-end gap-2">
                  <span className="text-xs tabular-nums">{i.conceded}</span>
                  <span className="h-3 rounded-l bg-dado-outro" style={{ width: `${(i.conceded / max) * 80}%` }} aria-hidden="true" />
                </span>
              </td>
              <th scope="row" className="px-2 py-1 text-center text-xs font-normal whitespace-nowrap text-texto-2 tabular-nums">
                {i.label}
              </th>
              <td className="py-1">
                <span className="flex items-center gap-2">
                  <span className="h-3 rounded-r bg-dado" style={{ width: `${(i.scored / max) * 80}%` }} aria-hidden="true" />
                  <span className="text-xs tabular-nums">{i.scored}</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-2 text-xs text-texto-2">
        {matches} {matches === 1 ? "jogo" : "jogos"} com o minuto de todos os golos. Descontos contam no fim de cada parte.
      </figcaption>
    </figure>
  );
}

export function EstatisticasEquipa({ stats }: { stats: TeamSeasonStats }) {
  return (
    <div className="space-y-5">
      <section aria-labelledby={`registo-${stats.competition.id}`}>
        <h3 id={`registo-${stats.competition.id}`} className="mb-2 text-sm font-semibold">
          Casa e fora
        </h3>
        <RegistoCasaFora record={stats.record} />
      </section>
      {stats.metrics.length > 0 ? (
        <section aria-labelledby={`medias-${stats.competition.id}`}>
          <h3 id={`medias-${stats.competition.id}`} className="mb-2 text-sm font-semibold">
            Médias por jogo
          </h3>
          <div className="overflow-hidden rounded-lg border border-linha bg-superficie">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Médias por jogo e posição na competição em cada métrica</caption>
              <thead className="text-xs text-texto-2">
                <tr className="border-b border-linha">
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    Métrica
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Valor
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Na competição
                  </th>
                </tr>
              </thead>
              <tbody>
                {stats.metrics.map((m) => (
                  <tr key={m.id} className="border-b border-linha last:border-b-0">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {m.label}
                      {m.matches < stats.record.total.played ? (
                        <span className="block text-xs text-texto-2">
                          em {m.matches} de {stats.record.total.played} jogos
                        </span>
                      ) : null}
                    </th>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">{m.unit === "pct" ? `${formatDecimal(m.value, 0)}%` : formatDecimal(m.value, m.id === "xg" ? 2 : 1)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {m.rank !== null && m.rankOf > 1 ? (
                        <span title={m.better === "lower" ? "1.º = menos" : "1.º = mais"}>
                          {ordinal(m.rank)} <span className="text-texto-2">de {m.rankOf}</span>
                        </span>
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-linha px-3 py-2 text-xs text-texto-2">Na competição, 1.º é o melhor: mais golos, menos golos sofridos, menos faltas e cartões.</p>
          </div>
        </section>
      ) : null}
      {stats.goalsByInterval ? (
        <section aria-labelledby={`intervalos-${stats.competition.id}`}>
          <h3 id={`intervalos-${stats.competition.id}`} className="mb-2 text-sm font-semibold">
            Golos por intervalo de 15 minutos
          </h3>
          <GolosPorIntervalo intervals={stats.goalsByInterval} matches={stats.matchesWithEvents} />
        </section>
      ) : null}
    </div>
  );
}
