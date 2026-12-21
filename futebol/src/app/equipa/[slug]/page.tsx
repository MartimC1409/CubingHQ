import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Classificacao } from "@/components/Classificacao";
import { Escudo } from "@/components/Escudo";
import { Forma } from "@/components/Forma";
import { Origem } from "@/components/Origem";
import { BotaoSeguir } from "@/components/listas/BotaoSeguir";
import { ListaSimplesJogos } from "@/components/listas/ListaSimplesJogos";
import { POSITION_LABEL } from "@/config/estatisticas";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import { isFinished } from "@/domain/status";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const repo = await getRepository();
  const data = await repo.teamPage(slug);
  if (!data) return { title: "Equipa não encontrada" };
  return {
    title: data.team.name,
    description: `Jogos, resultados, classificação e plantel: ${data.team.name}.`,
    alternates: { canonical: `/equipa/${slug}` },
    robots: repo.mode === "demo" ? { index: false, follow: false } : undefined,
  };
}

export default function EquipaPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="esqueleto m-4 h-96 rounded-lg" aria-busy="true" />}>
      <Equipa params={params} />
    </Suspense>
  );
}

async function Equipa({ params }: { params: Params }) {
  const { slug } = await params;
  const [repo, timeZone] = await Promise.all([getRepository(), getTimeZone()]);
  const data = await repo.teamPage(slug);
  if (!data) notFound();
  const { team } = data;
  const past = data.matches.filter((m) => isFinished(m.status)).sort((a, b) => (b.kickoff ?? "").localeCompare(a.kickoff ?? ""));
  const upcoming = data.matches.filter((m) => !isFinished(m.status) && m.kickoff).sort((a, b) => (a.kickoff ?? "").localeCompare(b.kickoff ?? ""));
  const groups = (["G", "D", "M", "A"] as const).map((pos) => ({ pos, players: data.squad.filter((p) => p.position === pos) }));
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-4">
      <header className="flex items-center gap-4">
        <Escudo team={team} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">{team.name}</h1>
          <p className="text-sm text-texto-2">
            {[team.city, team.founded ? `Fundado em ${team.founded}` : null, team.venue].filter(Boolean).join(" · ")}
          </p>
          {team.coach ? <p className="text-sm text-texto-2">Treinador: {team.coach}</p> : null}
          {data.parent ? (
            <p className="text-sm">
              Equipa B de{" "}
              <Link href={`/equipa/${data.parent.slug}`} className="text-destaque underline">
                {data.parent.shortName}
              </Link>
            </p>
          ) : null}
        </div>
        <BotaoSeguir item={{ type: "team", id: team.id, slug: team.slug, name: team.shortName }} />
      </header>

      <section aria-labelledby="forma-equipa" className="flex items-center justify-between rounded-lg border border-linha bg-superficie p-3">
        <h2 id="forma-equipa" className="text-sm font-semibold">
          Forma
        </h2>
        <Forma results={[...data.form.results].reverse()} />
      </section>

      {upcoming.length > 0 ? (
        <section aria-labelledby="proximos">
          <h2 id="proximos" className="mb-2 text-base font-semibold">
            Próximos jogos
          </h2>
          <ListaSimplesJogos matches={upcoming.slice(0, 5)} timeZone={timeZone} showCompetition />
        </section>
      ) : null}

      <section aria-labelledby="resultados">
        <h2 id="resultados" className="mb-2 text-base font-semibold">
          Últimos resultados
        </h2>
        <ListaSimplesJogos matches={past.slice(0, 10)} timeZone={timeZone} showCompetition />
      </section>

      {data.standings.map((table) => (
        <section key={table.competition.id} aria-label={`Classificação ${table.competition.name}`}>
          <h2 className="mb-2 text-base font-semibold">
            <Link href={`/competicao/${table.competition.slug}`} className="hover:underline">
              {table.competition.name}
            </Link>
          </h2>
          <div className="rounded-lg border border-linha bg-superficie p-2">
            <Classificacao table={table} highlight={[team.id]} compact />
          </div>
        </section>
      ))}

      {data.squad.length > 0 ? (
        <section id="plantel" aria-labelledby="titulo-plantel" className="scroll-mt-16">
          <h2 id="titulo-plantel" className="mb-2 text-base font-semibold">
            Plantel
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {groups
              .filter((g) => g.players.length > 0)
              .map((g) => (
                <div key={g.pos} className="rounded-lg border border-linha bg-superficie p-3">
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">{POSITION_LABEL[g.pos].long}</h3>
                  <ul className="divide-y divide-linha text-sm">
                    {g.players.map((p) => (
                      <li key={p.player.id} className="flex min-h-9 items-center gap-2">
                        <span className="w-6 text-right text-xs text-texto-2">{p.number ?? ""}</span>
                        {p.player.slug ? (
                          <Link href={`/jogador/${p.player.slug}`} className="hover:underline">
                            {p.player.name}
                          </Link>
                        ) : (
                          p.player.name
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </section>
      ) : null}

      <Origem provenance={team.provenance} timeZone={timeZone} />
    </div>
  );
}
