import Link from "next/link";
import type { ReactNode } from "react";
import { Escudo } from "@/components/Escudo";
import { Rating } from "@/components/Rating";
import type { HiddenPlayers } from "@/data/competicao";
import type { CompetitionStats } from "@/data/tipos";
import type { TeamMetricId } from "@/domain/equipa";
import { formatDecimal } from "@/domain/formato";
import { RANKING_LIMIT, type RankingRow } from "@/domain/rankings";
import type { PlayerRef, TeamRef } from "@/domain/types";

interface Coluna<T> {
  label: string;
  /** Nome completo, quando o cabeçalho é abreviado. */
  title?: string;
  value: (row: RankingRow<T>) => ReactNode;
}

function NomeJogador({ player, team }: { player: PlayerRef; team: TeamRef }) {
  return (
    <span className="flex min-w-0 flex-col">
      {player.slug ? (
        <Link href={`/jogador/${player.slug}`} className="truncate hover:underline">
          {player.name}
        </Link>
      ) : (
        <span className="truncate">{player.name}</span>
      )}
      <span className="flex min-w-0 items-center gap-1 text-xs text-texto-2">
        <Escudo team={team} size={12} />
        <span className="truncate">{team.shortName}</span>
      </span>
    </span>
  );
}

function NomeEquipa({ team }: { team: TeamRef }) {
  return (
    <Link href={`/equipa/${team.slug}`} className="flex min-w-0 items-center gap-2 hover:underline">
      <Escudo team={team} size={16} />
      <span className="truncate">{team.shortName}</span>
    </Link>
  );
}

/** Empatados a mais do que isto no fim da tabela ficam resumidos numa linha. */
const TIE_SLACK = 3;

function Tabela<T extends PlayerRef | TeamRef>({
  id,
  title,
  rows: all,
  columns,
  kind,
  note,
  rest,
}: {
  id: string;
  title: string;
  rows: RankingRow<T>[];
  columns: Coluna<T>[];
  kind: "jogador" | "equipa";
  note?: ReactNode;
  /** Frase para os empatados que não cabem (ex.: «Mais 15 jogadores com 2 assistências.»). */
  rest: (count: number, row: RankingRow<T>) => string;
}) {
  const cell = "px-2 py-1.5 text-right tabular-nums";
  // O ranking nunca separa empatados; quando o último grupo é grande, resume-se numa linha.
  const last = all.at(-1);
  const rows = last && all.length > RANKING_LIMIT + TIE_SLACK ? all.filter((r) => r.position !== last.position) : all;
  const hidden = all.length - rows.length;
  return (
    <section aria-labelledby={id} className="rounded-lg border border-linha bg-superficie">
      <h3 id={id} className="px-3 pt-3 text-sm font-semibold">
        {title}
      </h3>
      <table className="mt-1 w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">{title}</caption>
        <thead className="text-xs text-texto-2">
          <tr className="border-b border-linha">
            <th scope="col" className="w-9 px-2 py-1.5 text-center font-normal">
              <abbr title="Posição">#</abbr>
            </th>
            <th scope="col" className="px-2 py-1.5 text-left font-normal">
              {kind === "jogador" ? "Jogador" : "Equipa"}
            </th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className={`${cell} w-16 font-normal`}>
                {c.title ? <abbr title={c.title}>{c.label}</abbr> : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={(row.item as { id: string }).id} className="border-b border-linha last:border-b-0">
              <td className="px-2 py-1.5 text-center text-texto-2 tabular-nums">{row.position}</td>
              <th scope="row" className="px-2 py-1.5 text-left font-normal">
                {kind === "jogador" ? <NomeJogador player={row.item as PlayerRef} team={row.team} /> : <NomeEquipa team={row.item as TeamRef} />}
              </th>
              {columns.map((c, i) => (
                <td key={c.label} className={`${cell} ${i === 0 ? "font-semibold" : "text-texto-2"}`}>
                  {c.value(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 && last ? <p className="border-t border-linha px-3 pt-2 text-xs text-texto-2">{rest(hidden, last)}</p> : null}
      {note ? <p className="px-3 pb-3 pt-2 text-xs text-texto-2">{note}</p> : <div className="pb-1" />}
    </section>
  );
}

/** Métricas de equipa mostradas na competição (as primeiras cinco equipas de cada uma). */
const TEAM_RANKINGS: TeamMetricId[] = ["golos", "sofridos", "xg", "possession", "shots_on_target", "pass_accuracy", "corners", "fouls"];
const TOP_TEAMS = 5;

function EquipasPorMetrica({ stats }: { stats: CompetitionStats }) {
  const cards = TEAM_RANKINGS.map((id) => {
    const rows = stats.teams
      .flatMap((t) => {
        const m = t.metrics.find((x) => x.id === id);
        return m ? [{ team: t.team, metric: m }] : [];
      })
      .sort((a, b) => (a.metric.rank ?? 999) - (b.metric.rank ?? 999) || a.team.name.localeCompare(b.team.name, "pt"))
      .slice(0, TOP_TEAMS);
    return { id, rows };
  }).filter((c) => c.rows.length > 0);
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="titulo-equipas-metricas" className="space-y-2">
      <h3 id="titulo-equipas-metricas" className="text-sm font-semibold">
        Estatísticas das equipas
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map(({ id, rows }) => {
          const first = rows[0]!.metric;
          return (
            <section key={id} aria-labelledby={`metrica-${id}`} className="rounded-lg border border-linha bg-superficie p-3">
              <h4 id={`metrica-${id}`} className="text-sm font-medium">
                {first.label}
                <span className="text-xs font-normal text-texto-2">{first.unit === "pct" ? " (média)" : " (por jogo)"}</span>
              </h4>
              <ol className="mt-2 space-y-1 text-sm">
                {rows.map(({ team, metric }) => (
                  <li key={team.id} className="flex items-center gap-2">
                    <span className="w-5 text-center text-xs text-texto-2 tabular-nums">{metric.rank ?? "–"}</span>
                    <span className="min-w-0 flex-1">
                      <NomeEquipa team={team} />
                    </span>
                    <span className="font-semibold tabular-nums">{metric.unit === "pct" ? `${formatDecimal(metric.value, 0)}%` : formatDecimal(metric.value, id === "xg" ? 2 : 1)}</span>
                  </li>
                ))}
              </ol>
              {first.better === "lower" ? <p className="mt-2 text-xs text-texto-2">Menos é melhor.</p> : null}
            </section>
          );
        })}
      </div>
      <p className="text-xs text-texto-2">Médias sobre os jogos com o dado disponível. Os números de cada equipa estão na página da equipa.</p>
    </section>
  );
}

/** Rankings da competição: só com dados gravados; sem eventos com marcador, os de jogadores não aparecem. */
const HIDDEN_TEXT: Record<NonNullable<HiddenPlayers>, string> = {
  formacao: "Competição de formação: mostramos apenas resultados e números das equipas, sem rankings de jogadores.",
  comunidade: "Resultados enviados pela comunidade: mostramos apenas números das equipas, sem rankings de jogadores, porque não sabemos a idade de quem joga.",
};

export function Rankings({ stats, hidden }: { stats: CompetitionStats; hidden: HiddenPlayers }) {
  const partial = stats.withEvents > 0 && stats.withEvents < stats.finished;
  const eventsNote = partial ? `Contados ${stats.withEvents} de ${stats.finished} jogos terminados: os restantes não têm os marcadores todos na fonte.` : null;
  const ratingNote = stats.ratings
    ? `${stats.ratings.kind === "fornecedor" ? "Rating da fonte" : `Rating Relvado ${stats.ratings.formulaVersion ?? ""}`.trim()}, média dos jogos com 15 minutos ou mais. Mínimo de ${stats.ratings.minGames} jogos.`
    : null;
  return (
    <div className="space-y-4">
      {hidden ? (
        <p className="rounded-lg border border-linha bg-superficie p-3 text-sm text-texto-2">{HIDDEN_TEXT[hidden]}</p>
      ) : stats.withEvents === 0 ? (
        <p className="rounded-lg border border-dashed border-linha-forte p-3 text-sm text-texto-2">Sem marcadores nem cartões disponíveis: a fonte desta competição não dá os eventos dos jogos.</p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {stats.scorers.length > 0 ? (
          <Tabela
            id="titulo-marcadores"
            title="Marcadores"
            kind="jogador"
            rows={stats.scorers}
            columns={[
              { label: "Golos", value: (r) => r.value },
              { label: "Pen.", title: "Golos de penálti", value: (r) => r.secondary ?? 0 },
            ]}
            note={eventsNote}
            rest={(n, r) => `Mais ${n} jogadores com ${r.value} ${r.value === 1 ? "golo" : "golos"}.`}
          />
        ) : null}
        {stats.assists.length > 0 ? (
          <Tabela id="titulo-assistencias" title="Assistências" kind="jogador" rows={stats.assists} columns={[{ label: "Assist.", title: "Assistências", value: (r) => r.value }]}
            note={eventsNote}
            rest={(n, r) => `Mais ${n} jogadores com ${r.value} ${r.value === 1 ? "assistência" : "assistências"}.`}
          />
        ) : null}
        {stats.ratings ? (
          <Tabela
            id="titulo-ratings"
            title="Melhores ratings"
            kind="jogador"
            rows={stats.ratings.rows}
            columns={[
              {
                label: "Rating",
                value: (r) => <Rating rating={{ value: r.value, kind: stats.ratings!.kind, formulaVersion: stats.ratings!.formulaVersion }} />,
              },
              { label: "Jogos", value: (r) => r.secondary ?? 0 },
            ]}
            note={ratingNote}
            rest={(n, r) => `Mais ${n} jogadores com média de ${formatDecimal(r.value)}.`}
          />
        ) : null}
        {stats.cards.length > 0 ? (
          <Tabela
            id="titulo-cartoes"
            title="Cartões"
            kind="jogador"
            rows={stats.cards}
            columns={[
              { label: "Am.", title: "Cartões amarelos", value: (r) => r.value },
              { label: "Verm.", title: "Cartões vermelhos (inclui por acumulação)", value: (r) => r.secondary ?? 0 },
            ]}
            note={eventsNote}
            rest={(n, r) => `Mais ${n} jogadores com ${r.value} ${r.value === 1 ? "amarelo" : "amarelos"} e ${r.secondary ?? 0} ${r.secondary === 1 ? "vermelho" : "vermelhos"}.`}
          />
        ) : null}
        {stats.cleanSheets.length > 0 ? (
          <Tabela
            id="titulo-sem-sofrer"
            title="Jogos sem sofrer golos"
            kind="equipa"
            rows={stats.cleanSheets}
            columns={[
              { label: "Sem sofrer", value: (r) => r.value },
              { label: "Jogos", value: (r) => r.secondary ?? 0 },
            ]}
            rest={(n, r) => `Mais ${n} equipas com ${r.value} ${r.value === 1 ? "jogo" : "jogos"} sem sofrer.`}
          />
        ) : null}
      </div>
      <EquipasPorMetrica stats={stats} />
    </div>
  );
}
