import Link from "next/link";
import type { StandingZone, StandingsTable } from "@/domain/types";
import { Escudo } from "./Escudo";
import { Forma } from "./Forma";

const ZONE_COLOR: Record<StandingZone["kind"], string> = {
  promotion: "var(--rating-4)",
  qualification: "var(--rating-4)",
  qualification_secondary: "var(--rating-2)",
  playoff: "var(--empate)",
  relegation_playoff: "var(--empate)",
  relegation: "var(--derrota)",
};

/** Tabela classificativa. Zonas marcadas com uma barra à esquerda e explicadas por baixo. */
export function Classificacao({ table, highlight = [], compact = false, caption, note }: { table: StandingsTable; highlight?: string[]; compact?: boolean; caption?: string; note?: string }) {
  const zoneOf = (position: number) => table.zones.find((z) => position >= z.fromPosition && position <= z.toPosition);
  const cell = "px-1.5 py-2 text-center";
  return (
    <div>
      {table.provisional ? (
        <p className="mb-2 rounded-md bg-ao-vivo-fundo px-3 py-2 text-xs font-medium text-ao-vivo">
          {table.liveMatches > 0
            ? "Classificação provisória: inclui jogos a decorrer."
            : "Classificação provisória: inclui resultados que ainda não estão na tabela oficial."}
        </p>
      ) : null}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[17rem] border-collapse text-sm">
          <caption className="sr-only">{caption ?? `Classificação ${table.competition.name}${table.seasonLabel ? ` ${table.seasonLabel}` : ""}`}</caption>
          <thead className="text-xs text-texto-2">
            <tr className="border-b border-linha">
              <th scope="col" className={`${cell} w-8`}>
                <abbr title="Posição">#</abbr>
              </th>
              <th scope="col" className="px-1.5 py-2 text-left">
                Equipa
              </th>
              <th scope="col" className={cell}>
                <abbr title="Jogos">J</abbr>
              </th>
              {!compact ? (
                <>
                  <th scope="col" className={`${cell} hidden sm:table-cell`}>
                    <abbr title="Vitórias">V</abbr>
                  </th>
                  <th scope="col" className={`${cell} hidden sm:table-cell`}>
                    <abbr title="Empates">E</abbr>
                  </th>
                  <th scope="col" className={`${cell} hidden sm:table-cell`}>
                    <abbr title="Derrotas">D</abbr>
                  </th>
                  <th scope="col" className={`${cell} hidden md:table-cell`}>
                    Golos
                  </th>
                </>
              ) : null}
              <th scope="col" className={cell}>
                <abbr title="Diferença de golos">DG</abbr>
              </th>
              <th scope="col" className={cell}>
                <abbr title="Pontos">P</abbr>
              </th>
              {!compact ? (
                <th scope="col" className="hidden px-1.5 py-2 text-left lg:table-cell">
                  Forma
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => {
              const zone = zoneOf(row.position);
              const mine = highlight.includes(row.team.id);
              return (
                <tr key={row.team.id} className={`border-b border-linha last:border-b-0 ${mine ? "bg-destaque-fundo" : ""}`}>
                  <td className={`${cell} relative font-medium`}>
                    {zone ? <span aria-hidden="true" className="absolute inset-y-1 left-0 w-1 rounded-r" style={{ background: ZONE_COLOR[zone.kind] }} /> : null}
                    {row.position}
                  </td>
                  <th scope="row" className="w-full max-w-0 px-1.5 py-2 text-left font-normal">
                    <Link href={`/equipa/${row.team.slug}`} className="flex min-w-0 items-center gap-2 hover:underline">
                      <Escudo team={row.team} size={18} />
                      <span className="truncate">{row.team.shortName}</span>
                      {row.pointsAdjustment !== 0 ? (
                        <span className="shrink-0 text-xs text-alerta" title={row.note ?? undefined}>
                          ({row.pointsAdjustment > 0 ? "+" : ""}
                          {row.pointsAdjustment})
                        </span>
                      ) : null}
                    </Link>
                  </th>
                  <td className={cell}>{row.played}</td>
                  {!compact ? (
                    <>
                      <td className={`${cell} hidden sm:table-cell`}>{row.won}</td>
                      <td className={`${cell} hidden sm:table-cell`}>{row.drawn}</td>
                      <td className={`${cell} hidden sm:table-cell`}>{row.lost}</td>
                      <td className={`${cell} hidden md:table-cell`}>
                        {row.goalsFor}:{row.goalsAgainst}
                      </td>
                    </>
                  ) : null}
                  <td className={cell}>{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                  <td className={`${cell} font-semibold`}>{row.points}</td>
                  {!compact ? (
                    <td className="hidden px-1.5 py-2 lg:table-cell">
                      <Forma results={row.form ?? []} />
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {table.zones.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-texto-2">
          {table.zones.map((z) => (
            <li key={z.id} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-3 w-1 rounded" style={{ background: ZONE_COLOR[z.kind] }} />
              {z.label} ({z.fromPosition === z.toPosition ? `${z.fromPosition}.º` : `${z.fromPosition}.º–${z.toPosition}.º`})
            </li>
          ))}
        </ul>
      ) : null}
      {table.rows.some((r) => r.note) ? (
        <ul className="mt-2 space-y-1 text-xs text-texto-2">
          {table.rows
            .filter((r) => r.note)
            .map((r) => (
              <li key={r.team.id}>
                {r.team.shortName}: {r.note}
              </li>
            ))}
        </ul>
      ) : null}
      {note ? <p className="mt-2 text-xs text-texto-2">{note}</p> : null}
      {table.computed ? (
        <p className="mt-2 text-xs text-texto-2">
          Classificação calculada pelo Relvado a partir dos resultados{table.competition.coverage === "D" ? " confirmados" : ""}.
        </p>
      ) : null}
    </div>
  );
}
