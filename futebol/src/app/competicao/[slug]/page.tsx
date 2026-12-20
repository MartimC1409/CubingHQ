import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Classificacao } from "@/components/Classificacao";
import { Origem, COVERAGE_LABEL } from "@/components/Origem";
import { ListaSimplesJogos } from "@/components/listas/ListaSimplesJogos";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import { isLive } from "@/domain/status";
import type { Match } from "@/domain/types";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const repo = await getRepository();
  const data = await repo.competitionPage(slug);
  if (!data) return { title: "Competição não encontrada" };
  return {
    title: `${data.competition.name}${data.seasonLabel ? ` ${data.seasonLabel}` : ""}`,
    description: `Classificação, resultados e calendário: ${data.competition.name}.`,
    alternates: { canonical: `/competicao/${slug}` },
    robots: repo.mode === "demo" ? { index: false, follow: false } : undefined,
  };
}

export default function CompeticaoPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="esqueleto m-4 h-96 rounded-lg" aria-busy="true" />}>
      <Competicao params={params} />
    </Suspense>
  );
}

/** Jornada a mostrar por omissão: a que tem jogos ao vivo, senão a próxima por jogar, senão a última. */
function defaultRound(rounds: [string, Match[]][]): string | null {
  const live = rounds.find(([, ms]) => ms.some((m) => isLive(m.status)));
  if (live) return live[0];
  const next = rounds.find(([, ms]) => ms.some((m) => m.status === "scheduled" || m.status === "time_tbd"));
  return next?.[0] ?? rounds[rounds.length - 1]?.[0] ?? null;
}

async function Competicao({ params }: { params: Params }) {
  const { slug } = await params;
  const [repo, timeZone] = await Promise.all([getRepository(), getTimeZone()]);
  const data = await repo.competitionPage(slug);
  if (!data) notFound();
  const { competition: c } = data;
  const byRound = new Map<string, Match[]>();
  for (const m of data.matches) {
    const key = m.round ?? "Outros jogos";
    byRound.set(key, [...(byRound.get(key) ?? []), m]);
  }
  const rounds = [...byRound.entries()];
  const current = defaultRound(rounds);
  const undated = data.matches.filter((m) => !m.kickoff);
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-4">
      <header className="space-y-1">
        <p className="text-xs text-texto-2">
          {c.area}
          {data.seasonLabel ? ` · Época ${data.seasonLabel}` : ""}
        </p>
        <h1 className="text-xl font-semibold">{c.name}</h1>
        <p className="text-xs text-texto-2">
          {COVERAGE_LABEL[c.coverage]} (nível {c.coverage})
          {data.association ? ` · ${data.association.name}` : ""}
        </p>
      </header>

      {c.coverage === "D" ? (
        <aside className="rounded-lg border border-linha bg-superficie p-3 text-sm">
          <p>
            Resultados enviados pela comunidade e pelos clubes. Só os confirmados contam para a classificação.
            {data.association?.officialUrl ? (
              <>
                {" "}
                Consulta também a{" "}
                <a href={data.association.officialUrl} className="text-destaque underline" rel="noopener noreferrer">
                  página oficial da associação
                </a>
                .
              </>
            ) : null}
          </p>
          <p className="mt-2 text-xs text-texto-2">O envio de resultados chega na Fase 6 (portal distrital).</p>
        </aside>
      ) : null}

      {data.standings ? (
        <section id="classificacao" aria-labelledby="titulo-classificacao" className="scroll-mt-16">
          <h2 id="titulo-classificacao" className="mb-2 text-base font-semibold">
            Classificação
          </h2>
          <div className="rounded-lg border border-linha bg-superficie p-2">
            <Classificacao table={data.standings} />
          </div>
        </section>
      ) : null}

      <section aria-labelledby="titulo-jogos">
        <h2 id="titulo-jogos" className="mb-2 text-base font-semibold">
          Jogos
        </h2>
        {current ? (
          <div className="mb-3">
            <h3 className="mb-1 text-sm font-medium text-texto-2">{current}</h3>
            <ListaSimplesJogos matches={byRound.get(current) ?? []} timeZone={timeZone} />
          </div>
        ) : null}
        <details className="group rounded-lg border border-linha bg-superficie">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium">
            Todas as jornadas e eliminatórias
            <span aria-hidden="true" className="text-texto-2 transition-transform group-open:rotate-90">
              ›
            </span>
          </summary>
          <div className="space-y-3 p-2 pt-0">
            {rounds.map(([round, matches]) => (
              <div key={round}>
                <h3 className="mb-1 px-1 text-sm font-medium text-texto-2">{round}</h3>
                <ListaSimplesJogos matches={matches} timeZone={timeZone} />
              </div>
            ))}
          </div>
        </details>
        {undated.length > 0 ? <p className="mt-2 text-xs text-texto-2">{undated.length} jogo(s) adiado(s) sem nova data.</p> : null}
      </section>

      <Origem provenance={c.provenance} timeZone={timeZone} />
    </div>
  );
}
