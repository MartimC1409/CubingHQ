import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Escudo } from "@/components/Escudo";
import { Origem } from "@/components/Origem";
import { Rating } from "@/components/Rating";
import { Separadores, type Separador } from "@/components/jogo/Separadores";
import { Caracteristicas, Percentis } from "@/components/jogador/Caracteristicas";
import { Carreira } from "@/components/jogador/Carreira";
import { EstatisticasEpoca } from "@/components/jogador/EstatisticasEpoca";
import { EvolucaoRating } from "@/components/jogador/EvolucaoRating";
import { JogoAJogo } from "@/components/jogador/JogoAJogo";
import { LigacaoComparar } from "@/components/comparar/LigacaoComparar";
import { Silhueta } from "@/components/jogador/Silhueta";
import { POSITION_LABEL } from "@/config/estatisticas";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import type { PlayerPageData, PlayerSeason } from "@/data/tipos";
import { mainRating, ratingTrend, savePercentage, type StatMode } from "@/domain/epoca";
import { playerParams } from "@/domain/comparar";
import { formatDecimal } from "@/domain/formato";
import { ageOn, dayKey, formatShortDate } from "@/domain/time";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const FOOT_LABEL = { direito: "Direito", esquerdo: "Esquerdo", ambos: "Ambos" } as const;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const repo = await getRepository();
  const data = await repo.playerPage(slug);
  if (!data) return { title: "Jogador não encontrado" };
  const { player } = data;
  return {
    title: player.name,
    description: `Estatísticas, rating e características de ${player.name}${data.team ? ` (${data.team.name})` : ""}.`,
    alternates: { canonical: `/jogador/${slug}` },
    robots: repo.mode === "demo" ? { index: false, follow: false } : undefined,
  };
}

export default function JogadorPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="esqueleto m-4 h-96 rounded-lg" aria-busy="true" aria-label="A carregar jogador" />}>
      <Jogador params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Jogador({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ slug }, query, repo, timeZone] = await Promise.all([params, searchParams, getRepository(), getTimeZone()]);
  const data = await repo.playerPage(slug);
  if (!data) notFound();
  const requested = typeof query.competicao === "string" ? query.competicao : null;
  const current = data.seasons.find((s) => s.line.competition.slug === requested) ?? data.seasons[0] ?? null;
  const mode: StatMode = query.modo === "jogo" || query.modo === "90" ? query.modo : "total";
  const href = (competicao: string | null, modo: StatMode, hash: string) => {
    const params = new URLSearchParams();
    if (competicao) params.set("competicao", competicao);
    if (modo !== "total") params.set("modo", modo);
    const qs = params.toString();
    return `/jogador/${slug}${qs ? `?${qs}` : ""}#${hash}`;
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Identidade
        data={data}
        today={dayKey(repo.generatedAt, timeZone)}
        compareHref={current ? `/comparar?${playerParams([{ slug, competition: current.line.competition.slug }])}` : null}
      />
      {current && data.seasons.length > 1 ? (
        <nav aria-label="Competição" className="flex gap-2 overflow-x-auto px-4 pb-3">
          {data.seasons.map((s) => {
            const selected = s === current;
            return (
              <Link
                key={`${s.line.competition.id}-${s.line.seasonId}`}
                href={href(s.line.competition.slug, mode, "resumo")}
                aria-current={selected ? "true" : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm ${selected ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}
              >
                {s.line.competition.shortName} {s.line.seasonLabel ?? ""}
              </Link>
            );
          })}
        </nav>
      ) : null}
      {current ? (
        <Separadores label="Secções do jogador" tabs={tabs(data, current, mode, timeZone, (m) => href(current.line.competition.slug, m, "estatisticas"))} />
      ) : (
        <p className="px-4 py-6 text-sm text-texto-2">Sem estatísticas disponíveis para este jogador.</p>
      )}
      <div className="space-y-1 px-4 py-4">
        <Origem provenance={data.player.provenance} timeZone={timeZone} />
        {current?.line.summary.lastMatchAt ? (
          <p className="text-xs text-texto-2">Estatísticas até ao jogo de {formatShortDate(dayKey(current.line.summary.lastMatchAt, timeZone))}.</p>
        ) : null}
      </div>
    </div>
  );
}

function Identidade({ data, today, compareHref }: { data: PlayerPageData; today: string; compareHref: string | null }) {
  const { player, team } = data;
  const age = player.birthDate ? ageOn(player.birthDate, today) : null;
  const facts: [string, string][] = [];
  if (age !== null) facts.push(["Idade", `${age} anos`]);
  if (player.heightCm) facts.push(["Altura", `${formatDecimal(player.heightCm / 100, 2)} m`]);
  if (player.foot) facts.push(["Pé", FOOT_LABEL[player.foot]]);
  if (player.nationality) facts.push(["Nacionalidade", player.nationality]);
  return (
    <header className="space-y-3 px-4 py-4">
      <div className="flex items-center gap-4">
        {/* Só com foto licenciada; caso contrário, silhueta (secção 11). */}
        <Silhueta size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">{player.name}</h1>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-texto-2">
            {player.position ? <span>{POSITION_LABEL[player.position].long}</span> : null}
            {team ? (
              <Link href={`/equipa/${team.slug}`} className="inline-flex min-h-6 items-center gap-1 text-texto hover:underline">
                <Escudo team={team} size={16} />
                {team.shortName}
              </Link>
            ) : null}
            {data.number !== null ? <span>n.º {data.number}</span> : null}
          </p>
        </div>
        {compareHref ? <LigacaoComparar href={compareHref} /> : null}
      </div>
      {facts.length > 0 ? (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {facts.map(([label, value]) => (
            <div key={label} className="rounded-lg border border-linha bg-superficie px-3 py-2">
              <dt className="text-xs text-texto-2">{label}</dt>
              <dd className="text-sm font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </header>
  );
}

function tabs(data: PlayerPageData, current: PlayerSeason, mode: StatMode, timeZone: string, hrefFor: (m: StatMode) => string): Separador[] {
  const { line, characteristics } = current;
  const s = line.summary;
  const rating = mainRating(s);
  const kindLabel = rating?.kind === "fornecedor" ? "rating da fonte" : `rating Relvado v${rating?.formulaVersion ?? ""}`;
  const keeper = line.position === "G";
  const tiles: { label: string; value: string; detail?: string }[] = [
    { label: "Jogos", value: String(s.appearances), ...(s.starts !== null ? { detail: `${s.starts} a titular` } : {}) },
    { label: "Minutos", value: s.minutes === null ? "–" : String(s.minutes) },
  ];
  if (keeper) {
    const pct = savePercentage(s);
    tiles.push({ label: "Sem sofrer", value: s.cleanSheets === null ? "–" : String(s.cleanSheets) });
    tiles.push({ label: "Defesas", value: s.totals.saves == null ? "–" : String(s.totals.saves), ...(pct !== null ? { detail: `${formatDecimal(pct, 0)}% dos remates à baliza` } : {}) });
  } else {
    tiles.push({ label: "Golos", value: s.totals.goals == null ? "–" : String(s.totals.goals) });
    tiles.push({ label: "Assistências", value: s.totals.assists == null ? "–" : String(s.totals.assists) });
  }
  const trend = ratingTrend(data.appearances, rating).map(({ appearance: a, value }) => ({
    value,
    label: a.opponent.tla ?? a.opponent.shortName,
    description: `${a.side === "home" ? "em casa contra" : "fora contra"} ${a.opponent.name}, ${a.match.kickoff ? formatShortDate(dayKey(a.match.kickoff, timeZone)) : "sem data"}, ${a.match.competition.name}`,
    href: `/jogo/${a.match.slug}`,
  }));
  const competition = `${line.competition.name}${line.seasonLabel ? ` ${line.seasonLabel}` : ""}`;

  return [
    {
      id: "resumo",
      label: "Resumo",
      content: (
        <div className="space-y-5">
          <section aria-labelledby="resumo-epoca">
            <h2 id="resumo-epoca" className="mb-2 text-base font-semibold">
              {competition}
            </h2>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {tiles.map((t) => (
                <div key={t.label} className="rounded-lg border border-linha bg-superficie px-3 py-2">
                  <dt className="text-xs text-texto-2">{t.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{t.value}</dd>
                  {t.detail ? <dd className="text-xs text-texto-2">{t.detail}</dd> : null}
                </div>
              ))}
              <div className="rounded-lg border border-linha bg-superficie px-3 py-2">
                <dt className="text-xs text-texto-2">Rating médio</dt>
                <dd className="flex items-center gap-2 py-0.5">
                  <Rating rating={rating ? { value: Math.round(rating.value * 10) / 10, kind: rating.kind, source: rating.source, formulaVersion: rating.formulaVersion } : null} size="md" />
                </dd>
                {rating ? <dd className="text-xs text-texto-2">{rating.kind === "fornecedor" ? "da fonte" : `Relvado v${rating.formulaVersion}`} · {rating.count} jogos</dd> : null}
              </div>
            </dl>
          </section>
          {trend.length > 0 ? (
            <section aria-labelledby="evolucao-rating">
              <h2 id="evolucao-rating" className="mb-2 text-base font-semibold">
                Rating nos últimos {trend.length} jogos
              </h2>
              <EvolucaoRating points={trend} kindLabel={kindLabel} />
            </section>
          ) : null}
          <section aria-labelledby="caracteristicas">
            <h2 id="caracteristicas" className="mb-2 text-base font-semibold">
              Características
            </h2>
            <Caracteristicas result={characteristics} competition={competition} timeZone={timeZone} />
          </section>
        </div>
      ),
    },
    {
      id: "estatisticas",
      label: "Estatísticas",
      content: (
        <div className="space-y-5">
          <section aria-labelledby="estatisticas-epoca">
            <h2 id="estatisticas-epoca" className="mb-2 text-base font-semibold">
              {competition}
            </h2>
            <EstatisticasEpoca summary={s} position={line.position} mode={mode} hrefFor={hrefFor} />
          </section>
          {characteristics.status === "ok" ? (
            <section aria-labelledby="percentis">
              <h2 id="percentis" className="mb-2 text-base font-semibold">
                Percentis
              </h2>
              <Percentis result={characteristics} />
            </section>
          ) : null}
        </div>
      ),
    },
    { id: "jogos", label: "Jogos", content: <JogoAJogo appearances={data.appearances} timeZone={timeZone} /> },
    { id: "carreira", label: "Épocas", content: <Carreira lines={data.seasons.map((x) => x.line)} /> },
  ];
}
