import Link from "next/link";
import { CHARACTERISTICS_MIN_MINUTES, POSITION_PLURAL, formatMetricValue, type CharacteristicsResult } from "@/domain/caracteristicas";
import { dayKey, formatShortDate } from "@/domain/time";
import { Radar } from "./Radar";

/** Nota com a amostra e a data, sempre visível (secção 6.2). */
export function NotaAmostra({ result, competition, timeZone }: { result: CharacteristicsResult; competition: string; timeZone: string }) {
  if (!result.position) return null;
  return (
    <p className="text-xs text-texto-2">
      Comparação com {result.groupSize} {POSITION_PLURAL[result.position]} com {result.minMinutes} minutos ou mais em {competition}
      {result.asOf ? `, com dados até ${formatShortDate(dayKey(result.asOf, timeZone))}` : ""}.{" "}
      <Link href="/como-calculamos#caracteristicas" className="underline">
        Como calculamos
      </Link>
    </p>
  );
}

export function Caracteristicas({ result, competition, timeZone }: { result: CharacteristicsResult; competition: string; timeZone: string }) {
  if (result.status === "indisponivel") {
    return (
      <div className="space-y-1 rounded-lg border border-linha bg-superficie-2 p-3 text-sm">
        <p className="font-medium">Sem características para mostrar</p>
        <p className="text-texto-2">{result.message}</p>
        {result.reason === "minutos" ? (
          <p className="text-xs text-texto-2">O mínimo de {CHARACTERISTICS_MIN_MINUTES} minutos evita conclusões tiradas de poucos jogos.</p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Radar
        title={`Características em percentis face a ${POSITION_PLURAL[result.position!]} de ${competition}`}
        axes={result.axes.map((a) => a.label)}
        series={[{ label: "Jogador", values: result.axes.map((a) => a.percentile), color: "var(--dado)" }]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Destaques title="Pontos fortes" empty="Nenhuma métrica no percentil 80 ou acima." items={result.strengths} />
        <Destaques title="Pontos fracos" empty="Nenhuma métrica no percentil 20 ou abaixo." items={result.weaknesses} />
      </div>
      <NotaAmostra result={result} competition={competition} timeZone={timeZone} />
    </div>
  );
}

function Destaques({ title, empty, items }: { title: string; empty: string; items: { axis: string; text: string }[] }) {
  return (
    <section className="rounded-lg border border-linha bg-superficie p-3">
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">{title}</h4>
      {items.length === 0 ? (
        <p className="text-sm text-texto-2">{empty}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {items.map((h) => (
            <li key={h.text}>
              <span className="font-medium">{h.axis}.</span> {h.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Percentis por métrica: a vista em tabela do radar. */
export function Percentis({ result }: { result: CharacteristicsResult }) {
  if (result.status !== "ok") return null;
  return (
    <div className="overflow-hidden rounded-lg border border-linha bg-superficie">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Percentis por métrica face a jogadores da mesma posição e competição</caption>
        <thead className="text-xs text-texto-2">
          <tr className="border-b border-linha">
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Métrica
            </th>
            <th scope="col" className="px-2 py-2 text-right font-medium">
              Valor
            </th>
            <th scope="col" className="w-2/5 px-3 py-2 text-left font-medium">
              Percentil
            </th>
          </tr>
        </thead>
        {result.axes.map((axis) => (
          <tbody key={axis.id} className="border-b border-linha last:border-b-0">
            <tr>
              <th scope="rowgroup" colSpan={3} className="bg-superficie-2 px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-texto-2">
                {axis.label}
              </th>
            </tr>
            {axis.metrics.map((m) => (
              <tr key={m.id}>
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {m.label}
                  {m.inverted ? <span className="block text-xs text-texto-2">menos é melhor</span> : null}
                </th>
                <td className="px-2 py-2 text-right tabular-nums">{formatMetricValue(m).replace(" por 90 min", "")}</td>
                <td className="px-3 py-2">
                  {m.percentile === null ? (
                    <span className="text-texto-2">sem dados</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-superficie-2" aria-hidden="true">
                        <span className="block h-full rounded-full bg-dado" style={{ width: `${Math.max(2, m.percentile)}%` }} />
                      </span>
                      <span className="w-7 text-right text-xs font-semibold tabular-nums">{m.percentile}</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <p className="border-t border-linha px-3 py-2 text-xs text-texto-2">Valores «por 90 min» quando não são percentagens.</p>
    </div>
  );
}
