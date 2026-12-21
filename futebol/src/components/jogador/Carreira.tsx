import Link from "next/link";
import { Escudo } from "@/components/Escudo";
import { mainRating, type SeasonLine } from "@/domain/epoca";
import { formatDecimal } from "@/domain/formato";

/** Épocas e competições: uma linha por competição e época, com o tipo de rating indicado. */
export function Carreira({ lines }: { lines: SeasonLine[] }) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-linha bg-superficie">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Jogos, minutos, golos, assistências e rating médio por competição e época</caption>
        <thead className="text-xs text-texto-2">
          <tr className="border-b border-linha">
            <th scope="col" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-medium">
              Competição
            </th>
            <th scope="col" className="px-2 py-2 text-center font-medium" title="Jogos">
              J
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
          {lines.map((l) => {
            const rating = mainRating(l.summary);
            return (
              <tr key={`${l.competition.id}-${l.seasonId}`} className="border-b border-linha last:border-b-0">
                <th scope="row" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-normal">
                  <Link href={`/competicao/${l.competition.slug}`} className="block truncate hover:underline">
                    {l.competition.name}
                  </Link>
                  <span className="flex items-center gap-1 text-xs text-texto-2">
                    <Escudo team={l.team} size={14} />
                    {l.team.shortName} · {l.seasonLabel ?? "época sem nome"}
                  </span>
                </th>
                <td className="px-2 py-2 text-center tabular-nums">{l.summary.appearances}</td>
                <td className="px-2 py-2 text-center tabular-nums">{l.summary.minutes ?? "–"}</td>
                <td className="px-2 py-2 text-center tabular-nums">{l.summary.totals.goals ?? "–"}</td>
                <td className="px-2 py-2 text-center tabular-nums">{l.summary.totals.assists ?? "–"}</td>
                <td className="px-2 py-2 text-center tabular-nums">
                  {rating ? (
                    <span title={rating.kind === "fornecedor" ? "Rating da fonte" : `Rating Relvado v${rating.formulaVersion}`}>
                      {formatDecimal(rating.value, 2)}
                      <span className="ml-1 text-[11px] text-texto-2">{rating.kind === "fornecedor" ? "fonte" : "Relvado"}</span>
                    </span>
                  ) : (
                    "–"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
