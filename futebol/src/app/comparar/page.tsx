import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Escudo } from "@/components/Escudo";
import { Avisos, Legenda } from "@/components/comparar/Avisos";
import { CopiarLigacao } from "@/components/comparar/CopiarLigacao";
import { Caracteristicas } from "@/components/jogador/Caracteristicas";
import { Radar } from "@/components/jogador/Radar";
import { POSITION_LABEL } from "@/config/estatisticas";
import { getRepository } from "@/data";
import { getTimeZone } from "@/data/fuso";
import type { PlayerPageData, PlayerSeason, Repository, TeamPageData } from "@/data/tipos";
import { CHARACTERISTICS_MIN_MINUTES, axesFor, formatMetricValue } from "@/domain/caracteristicas";
import {
  MAX_OVERLAY,
  MAX_PLAYERS,
  MAX_TEAMS,
  comparableRatings,
  parsePlayerParams,
  playerComparisonWarnings,
  playerParams,
  rankPercentile,
  teamComparisonWarnings,
} from "@/domain/comparar";
import { mainRating } from "@/domain/epoca";
import type { TeamSeasonStats } from "@/domain/equipa";
import { formatDecimal } from "@/domain/formato";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SERIES = ["var(--serie-1)", "var(--serie-2)", "var(--serie-3)"];

export async function generateMetadata(): Promise<Metadata> {
  const repo = await getRepository();
  return {
    title: "Comparar",
    description: "Compara dois a quatro jogadores ou duas equipas, com avisos quando a comparação é pouco justa.",
    alternates: { canonical: "/comparar" },
    robots: repo.mode === "demo" ? { index: false, follow: false } : { index: false, follow: true },
  };
}

export default function CompararPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="esqueleto m-4 h-96 rounded-lg" aria-busy="true" aria-label="A carregar comparação" />}>
      <Comparar searchParams={searchParams} />
    </Suspense>
  );
}

async function Comparar({ searchParams }: { searchParams: SearchParams }) {
  const [query, repo, timeZone] = await Promise.all([searchParams, getRepository(), getTimeZone()]);
  const mode = query.tipo === "equipas" ? "equipas" : "jogadores";
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Comparar</h1>
        <nav aria-label="O que comparar" className="flex gap-2">
          {(
            [
              ["jogadores", "Jogadores", "/comparar"],
              ["equipas", "Equipas", "/comparar?tipo=equipas"],
            ] as const
          ).map(([id, label, href]) => (
            <Link
              key={id}
              href={href}
              aria-current={mode === id ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${mode === id ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
      {mode === "jogadores" ? <CompararJogadores query={query} q={q} repo={repo} timeZone={timeZone} /> : <CompararEquipas query={query} q={q} repo={repo} />}
      <p className="text-xs text-texto-2">
        A comparação usa só dados guardados e mostra sempre de onde vêm.{" "}
        <Link href="/como-calculamos" className="underline">
          Como calculamos
        </Link>
      </p>
    </div>
  );
}

// ——— jogadores ———

interface PlayerEntry {
  slug: string;
  competition: string | null;
  page: PlayerPageData;
  season: PlayerSeason | null;
}

async function CompararJogadores({ query, q, repo, timeZone }: { query: Record<string, string | string[] | undefined>; q: string; repo: Repository; timeZone: string }) {
  const selected = parsePlayerParams(query.j);
  const pages = await Promise.all(selected.map((s) => repo.playerPage(s.slug)));
  const entries: PlayerEntry[] = selected.flatMap((s, i) => {
    const page = pages[i];
    if (!page) return [];
    const season = page.seasons.find((x) => x.line.competition.slug === s.competition) ?? page.seasons[0] ?? null;
    return [{ slug: s.slug, competition: season?.line.competition.slug ?? null, page, season }];
  });
  const state = entries.map((e) => ({ slug: e.slug, competition: e.competition }));
  const href = (list: typeof state) => (list.length > 0 ? `/comparar?${playerParams(list)}` : "/comparar");
  const hits = q && entries.length < MAX_PLAYERS ? (await repo.search(q)).filter((h) => h.type === "player" && !state.some((s) => s.slug === h.slug)).slice(0, 8) : [];
  const comparable = entries.filter((e): e is PlayerEntry & { season: PlayerSeason } => e.season !== null);

  return (
    <>
      <section aria-labelledby="escolhidos" className="space-y-3">
        <h2 id="escolhidos" className="text-base font-semibold">
          Jogadores ({entries.length} de {MAX_PLAYERS})
        </h2>
        {entries.length === 0 ? <p className="text-sm text-texto-2">Escolhe entre 2 e 4 jogadores. Procura pelo nome.</p> : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {entries.map((e, i) => (
            <li key={e.slug} className="space-y-2 rounded-lg border border-linha bg-superficie p-3">
              <div className="flex items-center gap-2">
                {entries.length <= MAX_OVERLAY ? <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-sm" style={{ background: SERIES[i] }} /> : null}
                <Link href={`/jogador/${e.slug}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
                  {e.page.player.name}
                </Link>
                <Link href={href(state.filter((_, j) => j !== i))} className="inline-flex min-h-11 items-center px-2 text-sm text-texto-2 underline" aria-label={`Remover ${e.page.player.name}`}>
                  Remover
                </Link>
              </div>
              <p className="text-xs text-texto-2">
                {[e.page.player.position ? POSITION_LABEL[e.page.player.position].long : null, e.page.team?.shortName].filter(Boolean).join(" · ")}
              </p>
              {e.page.seasons.length > 1 ? (
                <nav aria-label={`Competição de ${e.page.player.name}`} className="flex flex-wrap gap-1">
                  {e.page.seasons.map((s) => {
                    const on = s === e.season;
                    return (
                      <Link
                        key={`${s.line.competition.id}-${s.line.seasonId}`}
                        href={href(state.map((x, j) => (j === i ? { ...x, competition: s.line.competition.slug } : x)))}
                        aria-current={on ? "true" : undefined}
                        className={`inline-flex min-h-11 items-center rounded-full border px-3 text-xs ${on ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha"}`}
                      >
                        {s.line.competition.shortName} {s.line.seasonLabel}
                      </Link>
                    );
                  })}
                </nav>
              ) : e.season ? (
                <p className="text-xs text-texto-2">
                  {e.season.line.competition.name} {e.season.line.seasonLabel}
                </p>
              ) : (
                <p className="text-xs text-texto-2">Sem estatísticas para comparar.</p>
              )}
            </li>
          ))}
        </ul>
        {entries.length < MAX_PLAYERS ? (
          <form method="get" action="/comparar" className="flex flex-wrap items-end gap-2" role="search">
            {state.map((s) => (
              <input key={s.slug} type="hidden" name="j" value={`${s.slug}${s.competition ? `~${s.competition}` : ""}`} />
            ))}
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
              Adicionar jogador
              <input name="q" type="search" defaultValue={q} placeholder="Nome do jogador" className="min-h-11 rounded-lg border border-linha-forte bg-superficie px-3" />
            </label>
            <button type="submit" className="min-h-11 rounded-lg bg-destaque px-4 text-sm font-semibold text-superficie">
              Procurar
            </button>
          </form>
        ) : null}
        {q && entries.length < MAX_PLAYERS ? (
          hits.length === 0 ? (
            <p className="text-sm text-texto-2">Nenhum jogador encontrado para «{q}».</p>
          ) : (
            <ul aria-label="Resultados da pesquisa" className="divide-y divide-linha rounded-lg border border-linha bg-superficie">
              {hits.map((h) => (
                <li key={h.slug}>
                  <Link href={href([...state, { slug: h.slug, competition: null }])} className="flex min-h-11 items-center justify-between gap-3 px-3 text-sm hover:bg-superficie-2">
                    <span>
                      {h.name} <span className="text-texto-2">· {h.detail}</span>
                    </span>
                    <span className="text-destaque">Adicionar</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>

      {comparable.length >= 2 ? <ComparacaoJogadores entries={comparable} timeZone={timeZone} /> : null}
    </>
  );
}

function ComparacaoJogadores({ entries, timeZone }: { entries: (PlayerEntry & { season: PlayerSeason })[]; timeZone: string }) {
  const lines = entries.map((e) => e.season.line);
  const warnings = playerComparisonWarnings(lines);
  const mixedKeepers = warnings.some((w) => w.kind === "guarda-redes");
  const ok = entries.filter((e) => e.season.characteristics.status === "ok");
  const overlay = !mixedKeepers && entries.length <= MAX_OVERLAY && ok.length >= 2;
  const showRating = comparableRatings(lines);
  const position = lines[0]!.position;
  const metricRows = !mixedKeepers && position ? axesFor(position).flatMap((axis) => axis.metrics.map((m) => ({ axis: axis.label, metric: m }))) : [];
  const best = (values: (number | null)[], inverted = false) => {
    const known = values.filter((v): v is number => v !== null);
    if (known.length < 2) return null;
    return inverted ? Math.min(...known) : Math.max(...known);
  };
  // Jogos e minutos são contexto, não desempenho: não se destaca o «melhor».
  const general: { label: string; values: (number | null)[]; format: (v: number) => string; highlight: boolean }[] = [
    { label: "Jogos", values: lines.map((l) => l.summary.appearances), format: String, highlight: false },
    { label: "Minutos", values: lines.map((l) => l.summary.minutes), format: String, highlight: false },
    { label: "Golos", values: lines.map((l) => l.summary.totals.goals ?? null), format: String, highlight: true },
    { label: "Assistências", values: lines.map((l) => l.summary.totals.assists ?? null), format: String, highlight: true },
  ];
  const rating = showRating ? lines.map((l) => mainRating(l.summary)).find((r) => r !== null) : null;
  if (rating) {
    general.push({
      label: rating.kind === "proprio" ? `Rating médio (Relvado, v${rating.formulaVersion})` : "Rating médio (da fonte)",
      values: lines.map((l) => mainRating(l.summary)?.value ?? null),
      format: (v) => formatDecimal(v, 2),
      highlight: true,
    });
  }

  return (
    <>
      <Avisos warnings={warnings} />
      <section aria-labelledby="radar-comparacao" className="space-y-3">
        <h2 id="radar-comparacao" className="text-base font-semibold">
          Características
        </h2>
        {overlay ? (
          <div className="space-y-2 rounded-lg border border-linha bg-superficie p-3">
            <Legenda items={ok.map((e) => ({ label: e.page.player.name, color: SERIES[entries.indexOf(e)]! }))} />
            <Radar
              title="Características em percentis, cada jogador face à sua posição e competição"
              axes={(ok[0]!.season.characteristics.status === "ok" ? ok[0]!.season.characteristics.axes : []).map((a) => a.label)}
              series={ok.map((e) => ({
                label: e.page.player.name,
                color: SERIES[entries.indexOf(e)]!,
                values: e.season.characteristics.status === "ok" ? e.season.characteristics.axes.map((a) => a.percentile) : [],
              }))}
            />
            {entries
              .filter((e) => !ok.includes(e))
              .map((e) => (
                <p key={e.slug} className="text-sm text-texto-2">
                  {e.page.player.name}: {e.season.characteristics.status === "indisponivel" ? e.season.characteristics.message : ""}
                </p>
              ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {entries.map((e) => (
              <div key={e.slug} className="space-y-2 rounded-lg border border-linha bg-superficie p-3">
                <h3 className="text-sm font-semibold">{e.page.player.name}</h3>
                <Caracteristicas result={e.season.characteristics} competition={`${e.season.line.competition.name} ${e.season.line.seasonLabel ?? ""}`.trim()} timeZone={timeZone} />
              </div>
            ))}
          </div>
        )}
        {!overlay && entries.length > MAX_OVERLAY ? (
          <p className="text-xs text-texto-2">Com quatro jogadores, um radar por jogador: quatro cores sobrepostas não se distinguem com segurança.</p>
        ) : null}
      </section>

      <section aria-labelledby="tabela-comparacao" className="space-y-2">
        <h2 id="tabela-comparacao" className="text-base font-semibold">
          Lado a lado
        </h2>
        {/* Focável: no telemóvel a tabela desliza na horizontal e tem de dar para o fazer com o teclado. */}
        <div tabIndex={0} role="region" aria-label="Tabela da comparação de jogadores" className="relative overflow-x-auto rounded-lg border border-linha bg-superficie">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Comparação de jogadores: o melhor valor de cada linha está a negrito</caption>
            <thead className="text-xs text-texto-2">
              <tr className="border-b border-linha">
                <th scope="col" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-medium">
                  <span className="sr-only">Métrica</span>
                </th>
                {entries.map((e, i) => (
                  <th key={e.slug} scope="col" className="min-w-24 px-2 py-2 text-right font-medium text-texto">
                    <span className="inline-flex items-center gap-1">
                      {overlay ? <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: SERIES[i] }} /> : null}
                      {e.page.player.shortName ?? e.page.player.name}
                    </span>
                    <span className="block font-normal text-texto-2">{e.season.line.competition.shortName}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {general.map((row) => {
                const top = row.highlight ? best(row.values) : null;
                return (
                  <tr key={row.label} className="border-b border-linha">
                    <th scope="row" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-normal">
                      {row.label}
                    </th>
                    {row.values.map((v, i) => (
                      <td key={i} className={`px-2 py-2 text-right tabular-nums ${v !== null && v === top ? "font-bold" : ""}`}>
                        {v === null ? "–" : row.format(v)}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {metricRows.map(({ axis, metric }, r) => {
                const values = lines.map((l) => metric.value(l.summary));
                const percentiles = entries.map((e) =>
                  e.season.characteristics.status === "ok" ? (e.season.characteristics.axes.flatMap((a) => a.metrics).find((m) => m.id === metric.id)?.percentile ?? null) : null,
                );
                const top = best(values, metric.inverted);
                const firstOfAxis = r === 0 || metricRows[r - 1]!.axis !== axis;
                return (
                  <tr key={metric.id} className={`border-b border-linha last:border-b-0 ${firstOfAxis ? "border-t-2 border-t-linha-forte" : ""}`}>
                    <th scope="row" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-normal">
                      {firstOfAxis ? <span className="block text-xs font-semibold uppercase tracking-wide text-texto-2">{axis}</span> : null}
                      {metric.label}
                      {metric.unit === "por90" ? <span className="text-xs text-texto-2"> /90</span> : null}
                    </th>
                    {values.map((v, i) => (
                      <td key={i} className={`px-2 py-2 text-right tabular-nums ${v !== null && v === top ? "font-bold" : ""}`}>
                        {v === null ? "–" : formatMetricValue({ unit: metric.unit, value: v }).replace(" por 90 min", "")}
                        {percentiles[i] !== null ? <span className="block text-xs font-normal text-texto-2">percentil {percentiles[i]}</span> : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {metricRows.length > 0 ? (
          <p className="text-xs text-texto-2">
            Valores por 90 minutos ou em percentagem. Cada percentil compara o jogador com os da mesma posição na sua competição, com {CHARACTERISTICS_MIN_MINUTES} minutos ou mais. A negrito, o melhor valor de cada linha.
          </p>
        ) : null}
        <CopiarLigacao />
      </section>
    </>
  );
}

// ——— equipas ———

const TEAM_RADAR = ["golos", "sofridos", "shots_total", "possession", "pass_accuracy", "tackles"] as const;

async function CompararEquipas({ query, q, repo }: { query: Record<string, string | string[] | undefined>; q: string; repo: Repository }) {
  const raw = query.e === undefined ? [] : Array.isArray(query.e) ? query.e : [query.e];
  const slugs = [...new Set(raw.filter((s) => /^[a-z0-9-]{1,120}$/.test(s)))].slice(0, MAX_TEAMS);
  const pages = (await Promise.all(slugs.map((s) => repo.teamPage(s)))).filter((p): p is TeamPageData => p !== null);
  const requested = typeof query.competicao === "string" ? query.competicao : null;
  const common = pages.length === 2 ? pages[0]!.seasonStats.filter((s) => pages[1]!.seasonStats.some((o) => o.competition.id === s.competition.id)).map((s) => s.competition) : [];
  const chosen = common.find((c) => c.slug === requested) ?? common[0] ?? null;
  const stats = pages.map((p) => p.seasonStats.find((s) => s.competition.id === chosen?.id) ?? p.seasonStats[0] ?? null);
  const href = (teams: string[], competicao: string | null = chosen?.slug ?? null) =>
    `/comparar?tipo=equipas${teams.map((t) => `&e=${t}`).join("")}${competicao && teams.length === 2 ? `&competicao=${competicao}` : ""}`;
  const current = pages.map((p) => p.team.slug);
  const hits = q && pages.length < MAX_TEAMS ? (await repo.search(q)).filter((h) => h.type === "team" && !current.includes(h.slug)).slice(0, 8) : [];

  return (
    <>
      <section aria-labelledby="equipas-escolhidas" className="space-y-3">
        <h2 id="equipas-escolhidas" className="text-base font-semibold">
          Equipas ({pages.length} de {MAX_TEAMS})
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {pages.map((p, i) => (
            <li key={p.team.id} className="flex items-center gap-2 rounded-lg border border-linha bg-superficie p-3">
              <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-sm" style={{ background: SERIES[i] }} />
              <Escudo team={p.team} size={20} />
              <Link href={`/equipa/${p.team.slug}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
                {p.team.name}
              </Link>
              <Link href={href(current.filter((s) => s !== p.team.slug), null)} className="inline-flex min-h-11 items-center px-2 text-sm text-texto-2 underline" aria-label={`Remover ${p.team.name}`}>
                Remover
              </Link>
            </li>
          ))}
        </ul>
        {pages.length < MAX_TEAMS ? (
          <form method="get" action="/comparar" className="flex flex-wrap items-end gap-2" role="search">
            <input type="hidden" name="tipo" value="equipas" />
            {current.map((s) => (
              <input key={s} type="hidden" name="e" value={s} />
            ))}
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
              Adicionar equipa
              <input name="q" type="search" defaultValue={q} placeholder="Nome da equipa" className="min-h-11 rounded-lg border border-linha-forte bg-superficie px-3" />
            </label>
            <button type="submit" className="min-h-11 rounded-lg bg-destaque px-4 text-sm font-semibold text-superficie">
              Procurar
            </button>
          </form>
        ) : null}
        {q && pages.length < MAX_TEAMS ? (
          hits.length === 0 ? (
            <p className="text-sm text-texto-2">Nenhuma equipa encontrada para «{q}».</p>
          ) : (
            <ul aria-label="Resultados da pesquisa" className="divide-y divide-linha rounded-lg border border-linha bg-superficie">
              {hits.map((h) => (
                <li key={h.slug}>
                  <Link href={href([...current, h.slug], null)} className="flex min-h-11 items-center justify-between gap-3 px-3 text-sm hover:bg-superficie-2">
                    <span>{h.detail}</span>
                    <span className="text-destaque">Adicionar</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {common.length > 1 ? (
          <nav aria-label="Competição" className="flex flex-wrap gap-2">
            {common.map((c) => (
              <Link
                key={c.id}
                href={href(current, c.slug)}
                aria-current={c.id === chosen?.id ? "true" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${c.id === chosen?.id ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}
              >
                {c.name}
              </Link>
            ))}
          </nav>
        ) : null}
      </section>
      {pages.length === 2 && stats[0] && stats[1] ? <ComparacaoEquipas stats={[stats[0], stats[1]]} /> : null}
      {pages.length === 2 && (!stats[0] || !stats[1]) ? <p className="text-sm text-texto-2">Sem estatísticas suficientes para comparar estas equipas.</p> : null}
    </>
  );
}

function ComparacaoEquipas({ stats }: { stats: [TeamSeasonStats, TeamSeasonStats] }) {
  const warnings = teamComparisonWarnings(stats);
  const metricIds = stats[0].metrics.map((m) => m.id).filter((id) => stats[1].metrics.some((m) => m.id === id));
  const radarIds = TEAM_RADAR.filter((id) => metricIds.includes(id));
  const metric = (s: TeamSeasonStats, id: string) => s.metrics.find((m) => m.id === id) ?? null;
  const per = (n: number, d: number) => (d > 0 ? formatDecimal(n / d, 2) : "–");
  const recordRows: [string, (s: TeamSeasonStats) => string][] = [
    ["Competição", (s) => s.competition.shortName],
    ["Jogos", (s) => String(s.record.total.played)],
    ["Vitórias", (s) => String(s.record.total.won)],
    ["Empates", (s) => String(s.record.total.drawn)],
    ["Derrotas", (s) => String(s.record.total.lost)],
    ["Pontos por jogo (3-1-0)", (s) => per(s.record.total.won * 3 + s.record.total.drawn, s.record.total.played)],
  ];
  return (
    <>
      <Avisos warnings={warnings} />
      {radarIds.length >= 3 ? (
        <section aria-labelledby="radar-equipas" className="space-y-2 rounded-lg border border-linha bg-superficie p-3">
          <h2 id="radar-equipas" className="text-base font-semibold">
            Posição relativa na competição
          </h2>
          <Legenda items={stats.map((s, i) => ({ label: s.team.name, color: SERIES[i]! }))} />
          <Radar
            title="Posição relativa de cada equipa na sua competição, em cada métrica (100 = a melhor)"
            axes={radarIds.map((id) => metric(stats[0], id)!.label)}
            series={stats.map((s, i) => ({ label: s.team.name, color: SERIES[i]!, values: radarIds.map((id) => rankPercentile(metric(s, id)?.rank ?? null, metric(s, id)?.rankOf ?? 0)) }))}
          />
          <p className="text-xs text-texto-2">100 = 1.º da competição nessa métrica; 0 = último. Golos sofridos: menos é melhor.</p>
        </section>
      ) : null}
      <section aria-labelledby="tabela-equipas" className="space-y-2">
        <h2 id="tabela-equipas" className="text-base font-semibold">
          Lado a lado
        </h2>
        <div tabIndex={0} role="region" aria-label="Tabela da comparação de equipas" className="overflow-x-auto rounded-lg border border-linha bg-superficie">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Comparação de equipas: valores por jogo e posição na competição</caption>
            <thead className="text-xs text-texto-2">
              <tr className="border-b border-linha">
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  <span className="sr-only">Métrica</span>
                </th>
                {stats.map((s, i) => (
                  <th key={s.team.id} scope="col" className="px-3 py-2 text-right font-medium text-texto">
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: SERIES[i] }} />
                      {s.team.shortName}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recordRows.map(([label, value]) => (
                <tr key={label} className="border-b border-linha">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {label}
                  </th>
                  {stats.map((s) => (
                    <td key={s.team.id} className="px-3 py-2 text-right tabular-nums">
                      {value(s)}
                    </td>
                  ))}
                </tr>
              ))}
              {metricIds.map((id) => {
                const ms = stats.map((s) => metric(s, id)!);
                const better = ms[0]!.better === "higher" ? Math.max(...ms.map((m) => m.value)) : Math.min(...ms.map((m) => m.value));
                return (
                  <tr key={id} className="border-b border-linha last:border-b-0">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {ms[0]!.label}
                    </th>
                    {ms.map((m, i) => (
                      <td key={i} className={`px-3 py-2 text-right tabular-nums ${m.value === better && ms[0]!.value !== ms[1]!.value ? "font-bold" : ""}`}>
                        {m.unit === "pct" ? `${formatDecimal(m.value, 0)}%` : formatDecimal(m.value, m.id === "xg" ? 2 : 1)}
                        {m.rank !== null && m.rankOf > 1 ? (
                          <span className="block text-xs font-normal text-texto-2">
                            {m.rank}.º de {m.rankOf}
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-texto-2">Médias por jogo; a negrito, o melhor valor da linha.</p>
        <CopiarLigacao />
      </section>
    </>
  );
}
