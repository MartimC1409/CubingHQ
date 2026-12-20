import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Classificacao } from "@/components/Classificacao";
import { Escudo } from "@/components/Escudo";
import { Origem } from "@/components/Origem";
import { Contagem } from "@/components/jogo/Contagem";
import { Estatisticas } from "@/components/jogo/Estatisticas";
import { Jogadores } from "@/components/jogo/Jogadores";
import { ConfrontoDireto, Onzes, Remates, Resumo } from "@/components/jogo/Paineis";
import { Separadores, type Separador } from "@/components/jogo/Separadores";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import type { MatchPageData } from "@/data/tipos";
import { STATUS_INFO, hasScoreToShow, isLive, liveClockLabel } from "@/domain/status";
import { dayKey, formatLongDate, formatTime } from "@/domain/time";
import type { Side } from "@/domain/types";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const repo = await getRepository();
  const data = await repo.matchPage(slug);
  if (!data) return { title: "Jogo não encontrado" };
  const m = data.detail.match;
  const score = m.score && hasScoreToShow(m) ? ` ${m.score.home}–${m.score.away} ` : " – ";
  return {
    title: `${m.home.shortName}${score}${m.away.shortName}`,
    description: `${m.competition.name}${m.round ? `, ${m.round}` : ""}: ${m.home.name} contra ${m.away.name}.`,
    alternates: { canonical: `/jogo/${m.slug}` },
    robots: repo.mode === "demo" ? { index: false, follow: false } : undefined,
  };
}

export default function JogoPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<JogoEsqueleto />}>
      <Jogo params={params} />
    </Suspense>
  );
}

async function Jogo({ params }: { params: Params }) {
  const { slug } = await params;
  const [repo, timeZone] = await Promise.all([getRepository(), getTimeZone()]);
  const data = await repo.matchPage(slug);
  if (!data) notFound();
  const { detail } = data;
  const m = detail.match;
  const tabs: Separador[] = [{ id: "resumo", label: "Resumo", content: <Resumo data={data} timeZone={timeZone} /> }];
  if (detail.stats && detail.stats.length > 0) {
    tabs.push({ id: "estatisticas", label: "Estatísticas", content: <Estatisticas stats={detail.stats} homeName={m.home.shortName} awayName={m.away.shortName} /> });
  }
  if (detail.lineups && detail.lineups.length > 0) tabs.push({ id: "onzes", label: "Onzes", content: <Onzes detail={detail} /> });
  if (detail.players && detail.players.length > 0) {
    tabs.push({ id: "jogadores", label: "Jogadores", content: <Jogadores players={detail.players} homeName={m.home.shortName} awayName={m.away.shortName} /> });
  }
  if (detail.shots && detail.shots.length > 0) tabs.push({ id: "remates", label: "Remates", content: <Remates detail={detail} /> });
  if (data.headToHead.length > 0) tabs.push({ id: "confronto", label: "Confronto direto", content: <ConfrontoDireto match={m} games={data.headToHead} timeZone={timeZone} /> });
  if (data.standings) {
    tabs.push({ id: "classificacao", label: "Classificação", content: <Classificacao table={data.standings} highlight={[m.home.id, m.away.id]} /> });
  }

  return (
    <article className="mx-auto max-w-4xl">
      <Cabecalho data={data} timeZone={timeZone} />
      <Separadores tabs={tabs} live={isLive(m.status)} />
      <footer className="px-4 pb-6">
        <Origem provenance={m.provenance} coverage={m.coverage} timeZone={timeZone} />
      </footer>
    </article>
  );
}

function Cabecalho({ data, timeZone }: { data: MatchPageData; timeZone: string }) {
  const m = data.detail.match;
  const live = isLive(m.status);
  const showScore = hasScoreToShow(m) && m.score !== null;
  const team = (side: Side) => {
    const t = side === "home" ? m.home : m.away;
    return (
      <Link href={`/equipa/${t.slug}`} className="flex min-w-0 flex-col items-center gap-2 text-center hover:underline">
        <Escudo team={t} size={52} />
        <span className="text-sm font-semibold leading-tight">{t.shortName}</span>
      </Link>
    );
  };
  const lines: string[] = [];
  if (m.halfTime && showScore && m.status !== "first_half") lines.push(`Intervalo ${m.halfTime.home}–${m.halfTime.away}`);
  if (m.decidedBy === "extra_time") lines.push("Após prolongamento");
  if (m.penalties) lines.push(`Penáltis ${m.penalties.home}–${m.penalties.away}`);
  if (m.aggregate) lines.push(`Agregado ${m.aggregate.home}–${m.aggregate.away}`);
  return (
    <header className="border-b border-linha bg-superficie">
      <p className="px-4 pt-3 text-center text-xs text-texto-2">
        <Link href={`/competicao/${m.competition.slug}`} className="font-medium text-texto hover:underline">
          {m.competition.name}
        </Link>
        {m.round ? ` · ${m.round}` : ""}
        {m.leg ? ` · ${m.leg}.ª mão` : ""}
      </p>
      <h1 className="sr-only">
        {m.home.name} contra {m.away.name}
      </h1>
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 px-4 py-4">
        {team("home")}
        <div className="flex min-w-28 flex-col items-center pt-2 text-center">
          {showScore ? (
            <p className={`text-4xl font-semibold tracking-tight ${live ? "text-ao-vivo" : ""}`}>
              <span className="sr-only">
                Resultado: {m.home.shortName} {m.score!.home}, {m.away.shortName} {m.score!.away}
              </span>
              <span aria-hidden="true">
                {m.score!.home}
                <span className="px-1.5 text-texto-2">–</span>
                {m.score!.away}
              </span>
            </p>
          ) : (
            <p className="text-2xl font-semibold">{m.kickoff && m.kickoffTimeKnown ? formatTime(m.kickoff, timeZone) : "–"}</p>
          )}
          <p className={`mt-1 text-sm ${live ? "font-semibold text-ao-vivo" : "text-texto-2"}`}>
            {live ? (
              <>
                <span aria-hidden="true" className="ponto-ao-vivo mr-1 inline-block size-1.5 rounded-full bg-ao-vivo align-middle" />
                {liveClockLabel(m)}
              </>
            ) : m.status === "scheduled" || m.status === "time_tbd" ? (
              m.kickoff ? formatLongDate(dayKey(m.kickoff, timeZone)) : "Data por marcar"
            ) : (
              STATUS_INFO[m.status].label
            )}
          </p>
          {m.status === "scheduled" && m.kickoff ? (
            <p className="text-xs text-texto-2">
              <Contagem kickoff={m.kickoff} />
            </p>
          ) : null}
          {lines.map((line) => (
            <p key={line} className="text-xs text-texto-2">
              {line}
            </p>
          ))}
        </div>
        {team("away")}
      </div>
    </header>
  );
}

function JogoEsqueleto() {
  return (
    <div role="status" aria-busy="true" aria-label="A carregar o jogo">
      <div className="space-y-4 border-b border-linha bg-superficie p-4">
        <div className="esqueleto mx-auto h-3 w-40 rounded" />
        <div className="grid grid-cols-3 items-center gap-4">
          <div className="esqueleto mx-auto size-14 rounded-full" />
          <div className="esqueleto mx-auto h-10 w-24 rounded" />
          <div className="esqueleto mx-auto size-14 rounded-full" />
        </div>
      </div>
      <div className="esqueleto h-11" />
      <div className="space-y-3 p-4">
        <div className="esqueleto h-24 rounded-lg" />
        <div className="esqueleto h-48 rounded-lg" />
      </div>
    </div>
  );
}
