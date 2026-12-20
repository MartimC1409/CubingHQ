import { Suspense } from "react";
import { FaixaDatas } from "@/components/jogos/FaixaDatas";
import { ListaJogos } from "@/components/jogos/ListaJogos";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import { dayKey, formatLongDate, isDayKey } from "@/domain/time";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function JogosPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<ListaEsqueleto />}>
      <Jogos searchParams={searchParams} />
    </Suspense>
  );
}

async function Jogos({ searchParams }: { searchParams: SearchParams }) {
  const [params, timeZone, repo] = await Promise.all([searchParams, getTimeZone(), getRepository()]);
  const today = dayKey(repo.generatedAt, timeZone);
  const requested = typeof params.dia === "string" ? params.dia : "";
  const day = isDayKey(requested) ? requested : today;
  const [{ matches, updatedAt }, competitions] = await Promise.all([repo.matchesForDay(day, timeZone), repo.competitions()]);
  return (
    <>
      <h1 className="sr-only">Jogos de {day === today ? "hoje" : formatLongDate(day)}</h1>
      <FaixaDatas day={day} today={today} />
      <div className="mx-auto max-w-3xl pt-3">
        <ListaJogos
          key={`${day}|${repo.generatedAt}`}
          day={day}
          today={today}
          timeZone={timeZone}
          renderedAt={repo.generatedAt}
          updatedAt={updatedAt}
          matches={matches}
          mode={repo.mode}
          competitions={competitions.map((c) => ({ id: c.id, slug: c.slug, name: c.name, area: c.area, scope: c.scope, type: c.type, sortOrder: c.sortOrder }))}
        />
      </div>
    </>
  );
}

function ListaEsqueleto() {
  return (
    <div role="status" aria-busy="true" aria-label="A carregar jogos">
      <div className="esqueleto h-14 border-b border-linha" />
      <div className="space-y-3 p-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-lg border border-linha bg-superficie">
            <div className="esqueleto h-10" />
            {Array.from({ length: 3 }, (_, j) => (
              <div key={j} className="flex items-center gap-3 border-t border-linha p-3">
                <div className="esqueleto h-4 w-10 rounded" />
                <div className="flex-1 space-y-2">
                  <div className="esqueleto h-4 w-1/2 rounded" />
                  <div className="esqueleto h-4 w-2/5 rounded" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
