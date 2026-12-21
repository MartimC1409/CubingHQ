import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { areaName } from "@/domain/area";
import { Classificacao } from "@/components/Classificacao";
import { Eliminatorias } from "@/components/competicao/Eliminatorias";
import { OnzeJornada } from "@/components/competicao/OnzeJornada";
import { Rankings } from "@/components/competicao/Rankings";
import { Vistas, chip } from "@/components/competicao/Vistas";
import { Separadores, type Separador } from "@/components/jogo/Separadores";
import { Origem, COVERAGE_LABEL } from "@/components/Origem";
import { ListaSimplesJogos } from "@/components/listas/ListaSimplesJogos";
import { getRepository } from "@/data";
import { hasMinors } from "@/data/competicao";
import { getTimeZone } from "@/data/fuso";
import type { CompetitionPageData } from "@/data/tipos";
import { knockoutRounds } from "@/domain/eliminatorias";
import { defaultRound, matchRounds, type MatchRound } from "@/domain/jornadas";
import type { StandingsTable } from "@/domain/types";
import { slugify } from "@/lib/text";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" && v.length > 0 && v.length <= 80 ? v : null);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const repo = await getRepository();
  const data = await repo.competitionPage(slug);
  if (!data) return { title: "Competição não encontrada" };
  return {
    title: `${data.competition.name}${data.seasonLabel ? ` ${data.seasonLabel}` : ""}`,
    description: `Classificação, resultados, eliminatórias, marcadores e calendário: ${data.competition.name}.`,
    alternates: { canonical: `/competicao/${slug}` },
    robots: repo.mode === "demo" ? { index: false, follow: false } : undefined,
  };
}

export default function CompeticaoPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="esqueleto m-4 h-96 rounded-lg" aria-busy="true" />}>
      <Competicao params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const VIEW_LABEL: Record<StandingsTable["type"], string> = { total: "Geral", home: "Casa", away: "Fora", form: "Forma" };
const VIEW_ORDER: StandingsTable["type"][] = ["total", "home", "away", "form"];

/** Tabelas de uma vista, agrupadas por fase (a mais recente primeiro) e por grupo. */
function TabelasDaVista({ data, type }: { data: CompetitionPageData; type: StandingsTable["type"] }) {
  const tables = data.standings.filter((t) => t.type === type);
  const order = (stage: string | null) => data.stages.find((s) => s.name === stage)?.order ?? 0;
  const stages = [...new Set(tables.map((t) => t.stage))].sort((a, b) => order(b) - order(a));
  const many = tables.length > 1;
  const view = type === "total" ? "" : `, ${VIEW_LABEL[type].toLowerCase()}`;
  const formNote = type === "form" ? `Pontos nos últimos ${Math.max(0, ...tables.flatMap((t) => t.rows.map((r) => r.played)))} jogos de cada equipa, em todas as fases desta competição.` : undefined;
  return (
    <div className="space-y-5">
      {stages.map((stage) => {
        const ofStage = tables.filter((t) => t.stage === stage);
        return (
          <div key={stage ?? ""} className="space-y-3">
            {many && stage ? <h3 className="text-sm font-semibold">{stage}</h3> : null}
            {ofStage.map((table) => (
              <div key={`${table.stage ?? ""}|${table.group ?? ""}`}>
                {table.group ? <h4 className="mb-1 text-sm font-medium text-texto-2">{table.group}</h4> : null}
                <div className="rounded-lg border border-linha bg-superficie p-2">
                  <Classificacao
                    table={table}
                    caption={`Classificação ${[data.competition.name, table.stage, table.group].filter(Boolean).join(", ")}${view}`}
                    note={formNote}
                  />
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function JogosDaRonda({ round, timeZone }: { round: MatchRound; timeZone: string }) {
  if (round.groups.length < 2) return <ListaSimplesJogos matches={round.matches} timeZone={timeZone} />;
  return (
    <div className="space-y-3">
      {round.groups.map((g) => (
        <div key={g.group ?? ""}>
          {g.group ? <h4 className="mb-1 px-1 text-xs font-medium text-texto-2">{g.group}</h4> : null}
          <ListaSimplesJogos matches={g.matches} timeZone={timeZone} />
        </div>
      ))}
    </div>
  );
}

async function Competicao({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ slug }, query, repo, timeZone] = await Promise.all([params, searchParams, getRepository(), getTimeZone()]);
  const season = one(query.epoca);
  const data = await repo.competitionPage(slug, season);
  if (!data) notFound();
  const { competition: c } = data;

  // Ligações dentro da página: mantêm a época escolhida e mudam só um parâmetro.
  const hrefWith = (key: string, value: string, hash: string) => {
    const sp = new URLSearchParams();
    if (season) sp.set("epoca", season);
    sp.set(key, value);
    return `/competicao/${slug}?${sp.toString()}#${hash}`;
  };

  const rounds = matchRounds(data.matches);
  const chosenRound = rounds.find((r) => r.key === one(query.jornada)) ?? defaultRound(rounds);
  const roundIndex = chosenRound ? rounds.indexOf(chosenRound) : -1;
  const undated = data.matches.filter((m) => !m.kickoff);
  const bracket = knockoutRounds(data.matches, data.stages);
  const minors = hasMinors(c.ageGroup);
  const stats = data.stats;
  const onzeRounds = (stats?.rounds ?? []).map((r) => ({ ...r, key: slugify(r.label) }));
  const hasOnze = onzeRounds.some((r) => r.onze.status === "ok");
  const lastOnze = [...onzeRounds].reverse().find((r) => r.onze.status === "ok");
  const chosenOnze = onzeRounds.find((r) => r.key === one(query.onze))?.key ?? lastOnze?.key ?? "";
  const hasStats = stats !== null && (stats.scorers.length > 0 || stats.cleanSheets.length > 0 || stats.ratings !== null || stats.teams.some((t) => t.metrics.length > 0));
  const views = VIEW_ORDER.filter((v) => data.standings.some((t) => t.type === v));

  const classificacao: Separador | null =
    data.standings.length > 0
      ? {
          id: "classificacao",
          label: "Classificação",
          content: <Vistas label="Vista da classificação" vistas={views.map((v) => ({ id: v, label: VIEW_LABEL[v], content: <TabelasDaVista data={data} type={v} /> }))} />,
        }
      : null;

  const eliminatorias: Separador | null = bracket.length > 0 ? { id: "eliminatorias", label: "Eliminatórias", content: <Eliminatorias rounds={bracket} timeZone={timeZone} /> } : null;

  const step = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-linha bg-superficie text-lg";
  const jogos: Separador = {
    id: "jogos",
    label: "Jogos",
    content: (
      <div className="space-y-3">
        {chosenRound ? (
          <>
            <nav aria-label="Escolher jornada" className="flex items-center justify-between gap-2">
              {rounds[roundIndex - 1] ? (
                <Link href={hrefWith("jornada", rounds[roundIndex - 1]!.key, "jogos")} scroll={false} className={step} aria-label={`Anterior: ${rounds[roundIndex - 1]!.label}`}>
                  ‹
                </Link>
              ) : (
                <span className="min-w-11" />
              )}
              <h3 className="text-center text-sm font-semibold">{chosenRound.label}</h3>
              {rounds[roundIndex + 1] ? (
                <Link href={hrefWith("jornada", rounds[roundIndex + 1]!.key, "jogos")} scroll={false} className={step} aria-label={`Seguinte: ${rounds[roundIndex + 1]!.label}`}>
                  ›
                </Link>
              ) : (
                <span className="min-w-11" />
              )}
            </nav>
            <JogosDaRonda round={chosenRound} timeZone={timeZone} />
          </>
        ) : (
          <p className="rounded-lg border border-dashed border-linha-forte p-4 text-sm text-texto-2">Sem jogos.</p>
        )}
        {rounds.length > 1 ? (
          <details className="group rounded-lg border border-linha bg-superficie">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium">
              Todas as jornadas e eliminatórias
              <span aria-hidden="true" className="text-texto-2 transition-transform group-open:rotate-90">
                ›
              </span>
            </summary>
            <div className="space-y-3 p-2 pt-0">
              {rounds.map((r) => (
                <div key={r.key}>
                  <h3 className="mb-1 px-1 text-sm font-medium text-texto-2">{r.label}</h3>
                  <JogosDaRonda round={r} timeZone={timeZone} />
                </div>
              ))}
            </div>
          </details>
        ) : null}
        {undated.length > 0 ? <p className="text-xs text-texto-2">{undated.length === 1 ? "1 jogo adiado sem nova data." : `${undated.length} jogos adiados sem nova data.`}</p> : null}
      </div>
    ),
  };

  const estatisticas: Separador | null = hasStats ? { id: "estatisticas", label: "Estatísticas", content: <Rankings stats={stats!} minors={minors} /> } : null;
  const onze: Separador | null =
    hasOnze && !minors ? { id: "onze", label: "Onze da jornada", content: <OnzeJornada rounds={onzeRounds} selected={chosenOnze} hrefFor={(key) => hrefWith("onze", key, "onze")} /> } : null;

  // Numa taça, a árvore vem antes dos jogos; numa liga, a classificação primeiro.
  const tabs = (classificacao ? [classificacao, jogos, eliminatorias] : [eliminatorias, jogos]).concat([estatisticas, onze]).filter((t): t is Separador => t !== null);

  return (
    <div className="mx-auto max-w-4xl py-4">
      <header className="space-y-1 px-4">
        <p className="text-xs text-texto-2">
          {areaName(c.area)}
          {data.seasonLabel ? ` · Época ${data.seasonLabel}` : ""}
        </p>
        <h1 className="text-xl font-semibold">{c.name}</h1>
        <p className="text-xs text-texto-2">
          {COVERAGE_LABEL[c.coverage]} (nível {c.coverage}){data.association ? ` · ${data.association.name}` : ""}
        </p>
      </header>

      {data.seasons.length > 1 ? (
        <nav aria-label="Épocas" className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {data.seasons.map((s, i) => (
            <Link key={s.label} href={i === 0 ? `/competicao/${slug}` : `/competicao/${slug}?epoca=${encodeURIComponent(s.label)}`} aria-current={s.current ? "page" : undefined} className={chip(s.current)}>
              {s.label}
            </Link>
          ))}
        </nav>
      ) : null}

      {c.coverage === "D" ? (
        <aside className="mx-4 mt-4 rounded-lg border border-linha bg-superficie p-3 text-sm">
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

      <div className="mt-4">
        <Separadores tabs={tabs} label="Secções da competição" />
      </div>

      <div className="px-4">
        <Origem provenance={c.provenance} timeZone={timeZone} />
      </div>
    </div>
  );
}
