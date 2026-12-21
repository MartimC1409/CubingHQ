import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Classificacao } from "@/components/Classificacao";
import { EstatisticasEquipa } from "@/components/equipa/EstatisticasEquipa";
import { EvolucaoPosicao } from "@/components/equipa/EvolucaoPosicao";
import { JogosEquipa } from "@/components/equipa/JogosEquipa";
import { PlantelEquipa } from "@/components/equipa/PlantelEquipa";
import { Separadores, type Separador } from "@/components/jogo/Separadores";
import { Escudo } from "@/components/Escudo";
import { Forma } from "@/components/Forma";
import { Origem } from "@/components/Origem";
import { BotaoSeguir } from "@/components/listas/BotaoSeguir";
import { LigacaoComparar } from "@/components/comparar/LigacaoComparar";
import { ListaSimplesJogos } from "@/components/listas/ListaSimplesJogos";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import type { SquadEntry } from "@/data/tipos";
import { CHARACTERISTICS_MIN_MINUTES } from "@/domain/caracteristicas";
import { formatDecimal } from "@/domain/formato";
import { isFinished, isLive } from "@/domain/status";
import { dayKey } from "@/domain/time";
import type { StandingRow, StandingsTable } from "@/domain/types";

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
  const byKickoff = (a: { kickoff: string | null }, b: { kickoff: string | null }) => (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9");
  const past = data.matches.filter((m) => isFinished(m.status)).sort((a, b) => byKickoff(b, a));
  const live = data.matches.filter((m) => isLive(m.status));
  const upcoming = data.matches.filter((m) => !isFinished(m.status) && !isLive(m.status) && m.kickoff).sort(byKickoff);
  const today = dayKey(repo.generatedAt, timeZone);
  const positions = data.standings
    .map((table) => ({ table, row: table.rows.find((r) => r.team.id === team.id) }))
    .filter((x): x is { table: StandingsTable; row: StandingRow } => x.row !== undefined);

  const tabs: Separador[] = [
    {
      id: "visao-geral",
      label: "Visão geral",
      content: (
        <div className="space-y-5">
          {live.length > 0 ? (
            <section aria-labelledby="ao-vivo-equipa">
              <h2 id="ao-vivo-equipa" className="mb-2 text-base font-semibold">
                A decorrer
              </h2>
              <ListaSimplesJogos matches={live} timeZone={timeZone} showCompetition />
            </section>
          ) : null}
          <div className="grid gap-5 sm:grid-cols-2">
            <section aria-labelledby="proximo-jogo">
              <h2 id="proximo-jogo" className="mb-2 text-base font-semibold">
                Próximo jogo
              </h2>
              <ListaSimplesJogos matches={upcoming.slice(0, 1)} timeZone={timeZone} showCompetition />
            </section>
            <section aria-labelledby="ultimo-jogo">
              <h2 id="ultimo-jogo" className="mb-2 text-base font-semibold">
                Último jogo
              </h2>
              <ListaSimplesJogos matches={past.slice(0, 1)} timeZone={timeZone} showCompetition />
            </section>
          </div>
          {positions.length > 0 ? (
            <section aria-labelledby="posicao-equipa">
              <h2 id="posicao-equipa" className="mb-2 text-base font-semibold">
                Posição
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {positions.map(({ table, row }) => (
                  <li key={table.competition.id} className="flex items-center justify-between gap-3 rounded-lg border border-linha bg-superficie px-3 py-2">
                    <Link href={`/competicao/${table.competition.slug}`} className="min-w-0 truncate text-sm hover:underline">
                      {table.competition.name}
                    </Link>
                    <span className="shrink-0 text-sm">
                      <span className="text-lg font-semibold tabular-nums">{row.position}.º</span>{" "}
                      <span className="text-texto-2 tabular-nums">
                        {row.points} pts · {row.played} J
                      </span>
                      {table.provisional ? <span className="ml-1 text-xs text-texto-2">(provisória)</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="forma-equipa" className="flex items-center justify-between rounded-lg border border-linha bg-superficie p-3">
            <h2 id="forma-equipa" className="text-sm font-semibold">
              Forma
            </h2>
            <Forma results={[...data.form.results].reverse()} />
          </section>
          <Destaques squad={data.squad} />
        </div>
      ),
    },
    { id: "jogos", label: "Jogos", content: <JogosEquipa teamId={team.id} matches={[...data.matches].sort(byKickoff)} timeZone={timeZone} /> },
  ];
  if (data.squad.length > 0) tabs.push({ id: "plantel", label: "Plantel", content: <PlantelEquipa squad={data.squad} today={today} /> });
  if (data.seasonStats.length > 0) {
    tabs.push({
      id: "estatisticas",
      label: "Estatísticas",
      content: (
        <div className="space-y-8">
          {data.seasonStats.map((stats) => (
            <section key={stats.competition.id} aria-labelledby={`est-${stats.competition.id}`}>
              <h2 id={`est-${stats.competition.id}`} className="mb-3 text-base font-semibold">
                {stats.competition.name}
                {stats.seasonLabel ? <span className="font-normal text-texto-2"> {stats.seasonLabel}</span> : null}
              </h2>
              <EstatisticasEquipa stats={stats} />
            </section>
          ))}
        </div>
      ),
    });
  }
  if (data.standings.length > 0) {
    tabs.push({
      id: "classificacao",
      label: "Classificação",
      content: (
        <div className="space-y-6">
          {data.standings.map((table) => {
            const history = data.positionHistory.find((h) => h.competition.id === table.competition.id);
            return (
              <section key={table.competition.id} aria-labelledby={`class-${table.competition.id}`} className="space-y-3">
                <h2 id={`class-${table.competition.id}`} className="text-base font-semibold">
                  <Link href={`/competicao/${table.competition.slug}`} className="hover:underline">
                    {table.competition.name}
                  </Link>
                </h2>
                <div className="rounded-lg border border-linha bg-superficie p-2">
                  <Classificacao table={table} highlight={[team.id]} compact />
                </div>
                {history ? (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">Posição por jornada</h3>
                    <EvolucaoPosicao history={history} />
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      ),
    });
  }

  return (
    <div className="mx-auto max-w-4xl">
      <header className="flex items-center gap-4 px-4 py-4">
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
        <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
          <BotaoSeguir item={{ type: "team", id: team.id, slug: team.slug, name: team.shortName }} />
          {data.seasonStats.length > 0 ? <LigacaoComparar href={`/comparar?tipo=equipas&e=${team.slug}`} /> : null}
        </div>
      </header>
      <Separadores label="Secções da equipa" tabs={tabs} live={live.length > 0} />
      <div className="px-4 py-4">
        <Origem provenance={team.provenance} timeZone={timeZone} />
      </div>
    </div>
  );
}

/** Melhores do plantel na época: só com estatísticas de jogadores; rating com 450 minutos ou mais. */
function Destaques({ squad }: { squad: SquadEntry[] }) {
  const withStats = squad.filter((p) => p.season !== null);
  if (withStats.length === 0) return null;
  const top = (value: (p: SquadEntry) => number | null) =>
    withStats
      .map((p) => ({ p, v: value(p) }))
      .filter((x): x is { p: SquadEntry; v: number } => x.v !== null && x.v > 0)
      .sort((a, b) => b.v - a.v)[0] ?? null;
  const kinds = withStats.map((p) => p.season!.rating?.kind).filter(Boolean);
  const mainKind = kinds.filter((k) => k === "fornecedor").length >= kinds.length / 2 ? "fornecedor" : "proprio";
  const items = [
    { label: "Melhor marcador", best: top((p) => p.season!.goals), format: (v: number) => `${v} ${v === 1 ? "golo" : "golos"}` },
    { label: "Mais assistências", best: top((p) => p.season!.assists), format: (v: number) => `${v} ${v === 1 ? "assistência" : "assistências"}` },
    {
      label: "Melhor rating médio",
      best: top((p) => (p.season!.rating && p.season!.rating.kind === mainKind && (p.season!.minutes ?? 0) >= CHARACTERISTICS_MIN_MINUTES ? p.season!.rating.value : null)),
      format: (v: number) => `${formatDecimal(v, 2)} (${mainKind === "fornecedor" ? "fonte" : "Relvado"})`,
    },
  ].filter((i) => i.best !== null);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="destaques-plantel">
      <h2 id="destaques-plantel" className="mb-2 text-base font-semibold">
        Destaques do plantel
      </h2>
      <dl className="grid gap-2 sm:grid-cols-3">
        {items.map((i) => (
          <div key={i.label} className="rounded-lg border border-linha bg-superficie px-3 py-2">
            <dt className="text-xs text-texto-2">{i.label}</dt>
            <dd className="text-sm font-semibold">
              {i.best!.p.player.slug ? (
                <Link href={`/jogador/${i.best!.p.player.slug}`} className="hover:underline">
                  {i.best!.p.player.name}
                </Link>
              ) : (
                i.best!.p.player.name
              )}
            </dd>
            <dd className="text-xs text-texto-2 tabular-nums">{i.format(i.best!.v)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-xs text-texto-2">Melhor rating entre quem tem {CHARACTERISTICS_MIN_MINUTES} minutos ou mais.</p>
    </section>
  );
}
