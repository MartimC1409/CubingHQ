import { ArrowLeftRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { POSITION_LABEL } from "@/config/estatisticas";
import { formatDecimal, minuteLabel } from "@/domain/formato";
import { factualSummary } from "@/domain/resumo";
import { isFinished } from "@/domain/status";
import { dayKey, formatShortDate, formatTime } from "@/domain/time";
import type { Lineup, LineupPlayer, Match, MatchDetail, MatchEvent, Shot, Side } from "@/domain/types";
import type { MatchPageData, TeamForm } from "@/data/tipos";
import { Escudo } from "@/components/Escudo";
import { Forma } from "@/components/Forma";
import { Rating } from "@/components/Rating";

function BolaIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5 10.8 6.5 9.8 9.8H6.2L5.2 6.5Z" fill="currentColor" />
    </svg>
  );
}

function Cartao({ color }: { color: "amarelo" | "vermelho" }) {
  return <span aria-hidden="true" className={`inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] ${color === "amarelo" ? "bg-[#f2c230]" : "bg-derrota"}`} />;
}

const EVENT_TEXT: Record<MatchEvent["type"], string> = {
  goal: "Golo",
  own_goal: "Autogolo",
  penalty_goal: "Golo de penálti",
  penalty_missed: "Penálti falhado",
  yellow_card: "Cartão amarelo",
  second_yellow: "Segundo amarelo",
  red_card: "Cartão vermelho",
  substitution: "Substituição",
  var: "VAR",
  goal_disallowed: "Golo anulado",
  shootout_scored: "Penálti marcado",
  shootout_missed: "Penálti falhado",
};

function EventIcon({ event }: { event: MatchEvent }) {
  if (event.cancelled) return <span className="text-texto-2 line-through"><BolaIcon /></span>;
  switch (event.type) {
    case "goal":
    case "penalty_goal":
    case "shootout_scored":
      return <span className="text-texto"><BolaIcon /></span>;
    case "own_goal":
      return <span className="text-alerta"><BolaIcon /></span>;
    case "yellow_card":
      return <Cartao color="amarelo" />;
    case "second_yellow":
    case "red_card":
      return <Cartao color="vermelho" />;
    case "substitution":
      return <ArrowLeftRight size={14} aria-hidden="true" className="text-texto-2" />;
    default:
      return <CircleAlert size={14} aria-hidden="true" className="text-texto-2" />;
  }
}

/** Relato do jogo: golos, cartões, substituições, VAR e desempate por penáltis. */
export function Relato({ detail }: { detail: MatchDetail }) {
  const events = detail.events ?? [];
  if (events.length === 0) return null;
  const main = events.filter((e) => e.period !== "PEN");
  const shootout = events.filter((e) => e.period === "PEN");
  // Resultado depois de cada golo, calculado antes de desenhar.
  const running = new Map<string, string>();
  let home = 0;
  let away = 0;
  for (const e of main) {
    if (!e.cancelled && (e.type === "goal" || e.type === "own_goal" || e.type === "penalty_goal")) {
      if (e.side === "home") home += 1;
      else away += 1;
      running.set(e.id, `${home}–${away}`);
    }
  }
  const row = (e: MatchEvent) => {
    const isGoal = running.has(e.id);
    const who = e.player?.name ?? (e.type === "var" ? "" : "Jogador por identificar");
    return (
      <li key={e.id} className={`flex items-start gap-2 py-2 ${e.side === "away" ? "flex-row-reverse text-right" : ""}`}>
        <span className="w-10 shrink-0 text-center text-xs font-semibold text-texto-2">{minuteLabel(e.minute, e.addedTime)}</span>
        <span className="mt-0.5 flex shrink-0 items-center">
          <EventIcon event={e} />
        </span>
        <span className="min-w-0 text-sm">
          <span className={`block ${e.cancelled ? "text-texto-2 line-through" : ""}`}>
            <span className="sr-only">{EVENT_TEXT[e.type]}{e.cancelled ? " (anulado)" : ""}: </span>
            {e.type === "substitution" ? (
              <>
                <span className="text-texto-2">Entra</span> {e.player?.name} · <span className="text-alerta">Sai</span> {e.playerOut?.name}
              </>
            ) : (
              who
            )}
            {isGoal ? <span className="ml-1 font-semibold">({running.get(e.id)})</span> : null}
          </span>
          {e.assist ? <span className="block text-xs text-texto-2">Assistência: {e.assist.name}</span> : null}
          {e.detail || e.type === "own_goal" || e.type === "penalty_missed" ? (
            <span className="block text-xs text-texto-2">{e.detail ?? EVENT_TEXT[e.type]}</span>
          ) : null}
        </span>
      </li>
    );
  };
  return (
    <section aria-labelledby="relato" className="rounded-lg border border-linha bg-superficie px-2">
      <h2 id="relato" className="sr-only">
        Relato
      </h2>
      <ol className="divide-y divide-linha">{main.map(row)}</ol>
      {shootout.length > 0 ? (
        <div className="border-t border-linha py-2">
          <h3 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">Desempate por penáltis</h3>
          <ol className="flex flex-wrap gap-1 px-2" aria-label="Penáltis por ordem">
            {shootout.map((e, i) => (
              <li key={e.id} className={`rounded px-2 py-1 text-xs ${e.type === "shootout_scored" ? "bg-superficie-2" : "text-alerta line-through"}`}>
                {i + 1}. {e.side === "home" ? detail.match.home.shortName : detail.match.away.shortName}: {e.player?.shortName ?? "?"} {e.type === "shootout_scored" ? "marcou" : "falhou"}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

function FormaEquipa({ name, form }: { name: string; form: TeamForm }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="truncate text-sm">{name}</span>
      <Forma results={[...form.results].reverse()} />
    </div>
  );
}

export function Resumo({ data, timeZone }: { data: MatchPageData; timeZone: string }) {
  const { detail } = data;
  const { match } = detail;
  const summary = factualSummary(detail);
  const absences = (detail.lineups ?? []).flatMap((l) => l.absences.map((a) => ({ ...a, side: l.side })));
  return (
    <div className="space-y-4">
      {summary ? (
        <section aria-labelledby="resumo-factual" className="rounded-lg border border-linha bg-superficie p-3">
          <h2 id="resumo-factual" className="mb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">
            {isFinished(match.status) ? "Resumo" : "Neste momento"}
          </h2>
          <p className="text-sm leading-relaxed">{summary}</p>
        </section>
      ) : null}
      <Relato detail={detail} />
      {(data.form.home.results.length > 0 || data.form.away.results.length > 0) && !isFinished(match.status) ? (
        <section aria-labelledby="forma" className="rounded-lg border border-linha bg-superficie px-3">
          <h2 id="forma" className="pt-3 text-xs font-semibold uppercase tracking-wide text-texto-2">
            Forma (últimos 5 jogos)
          </h2>
          <FormaEquipa name={match.home.shortName} form={data.form.home} />
          <FormaEquipa name={match.away.shortName} form={data.form.away} />
        </section>
      ) : null}
      {absences.length > 0 ? (
        <section aria-labelledby="ausencias" className="rounded-lg border border-linha bg-superficie p-3">
          <h2 id="ausencias" className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-2">
            Ausências
          </h2>
          <ul className="space-y-1 text-sm">
            {absences.map((a) => (
              <li key={`${a.side}-${a.player.id}`}>
                {a.player.name} <span className="text-texto-2">({a.side === "home" ? match.home.shortName : match.away.shortName} · {a.detail ?? a.reason})</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="info-jogo" className="rounded-lg border border-linha bg-superficie p-3">
        <h2 id="info-jogo" className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-2">
          Informação
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-texto-2">Competição</dt>
          <dd>
            <Link href={`/competicao/${match.competition.slug}`} className="hover:underline">
              {match.competition.name}
            </Link>
            {match.round ? ` · ${match.round}` : ""}
          </dd>
          <dt className="text-texto-2">Data</dt>
          <dd>{match.kickoff ? `${formatShortDate(dayKey(match.kickoff, timeZone))}${match.kickoffTimeKnown ? ` às ${formatTime(match.kickoff, timeZone)}` : " (hora por definir)"}` : "Por marcar"}</dd>
          {match.venue ? (
            <>
              <dt className="text-texto-2">Estádio</dt>
              <dd>{match.venue}</dd>
            </>
          ) : null}
          {match.referee ? (
            <>
              <dt className="text-texto-2">Árbitro</dt>
              <dd>{match.referee}</dd>
            </>
          ) : null}
          {match.attendance ? (
            <>
              <dt className="text-texto-2">Espectadores</dt>
              <dd>{match.attendance.toLocaleString("pt-PT")}</dd>
            </>
          ) : null}
        </dl>
        {match.note ? <p className="mt-2 text-sm text-texto-2">{match.note}</p> : null}
      </section>
    </div>
  );
}

function JogadorOnze({ p }: { p: LineupPlayer }) {
  return (
    <li className="flex min-h-10 items-center gap-2 py-1.5">
      <span className="w-6 shrink-0 text-right text-xs text-texto-2">{p.number ?? ""}</span>
      <span className="min-w-0 flex-1 text-sm">
        {p.player.slug ? (
          <Link href={`/jogador/${p.player.slug}`} className="truncate hover:underline">
            {p.player.name}
          </Link>
        ) : (
          <span className="truncate">{p.player.name}</span>
        )}
        {p.captain ? <abbr title="Capitão" className="ml-1 text-xs font-semibold text-texto-2 no-underline">C</abbr> : null}
        <span className="ml-1 inline-flex items-center gap-1 align-middle">
          {Array.from({ length: p.goals ?? 0 }, (_, i) => (
            <span key={i} role="img" className="text-texto" aria-label="golo"><BolaIcon /></span>
          ))}
          {(p.yellowCards ?? 0) > 0 ? <span role="img" aria-label="cartão amarelo"><Cartao color="amarelo" /></span> : null}
          {(p.redCards ?? 0) > 0 ? <span role="img" aria-label="cartão vermelho"><Cartao color="vermelho" /></span> : null}
        </span>
        <span className="block text-xs text-texto-2">
          {p.position ? POSITION_LABEL[p.position].long : ""}
          {p.subbedOutAt !== null ? ` · saiu aos ${p.subbedOutAt}'` : ""}
          {p.subbedInAt !== null ? ` · entrou aos ${p.subbedInAt}'` : ""}
        </span>
      </span>
      <Rating rating={p.rating} />
    </li>
  );
}

function OnzeEquipa({ lineup, team }: { lineup: Lineup; team: Match["home"] }) {
  return (
    <section aria-label={`Onze de ${team.shortName}`} className="rounded-lg border border-linha bg-superficie p-3">
      <header className="mb-2 flex items-center gap-2">
        <Escudo team={team} size={20} />
        <h3 className="flex-1 text-sm font-semibold">{team.shortName}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${lineup.status === "confirmado" ? "bg-superficie-2 text-texto" : "bg-destaque-fundo text-destaque"}`}>
          {lineup.status === "confirmado" ? "Onze confirmado" : "Onze provável"}
        </span>
      </header>
      <p className="mb-1 text-xs text-texto-2">
        {lineup.formation ? `Sistema ${lineup.formation}` : ""}
        {lineup.coach ? ` · Treinador: ${lineup.coach}` : ""}
      </p>
      <ul className="divide-y divide-linha">{lineup.starters.map((p) => <JogadorOnze key={p.player.id} p={p} />)}</ul>
      {lineup.substitutes.length > 0 ? (
        <>
          <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-texto-2">Suplentes</h4>
          <ul className="divide-y divide-linha">{lineup.substitutes.map((p) => <JogadorOnze key={p.player.id} p={p} />)}</ul>
        </>
      ) : null}
      {lineup.absences.length > 0 ? (
        <p className="mt-2 text-xs text-texto-2">Ausentes: {lineup.absences.map((a) => `${a.player.name} (${a.detail ?? a.reason})`).join(", ")}</p>
      ) : null}
    </section>
  );
}

export function Onzes({ detail }: { detail: MatchDetail }) {
  const lineups = detail.lineups ?? [];
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {(["home", "away"] as const).map((side) => {
        const lineup = lineups.find((l) => l.side === side);
        return lineup ? <OnzeEquipa key={side} lineup={lineup} team={side === "home" ? detail.match.home : detail.match.away} /> : null;
      })}
    </div>
  );
}

/** Mapa de remates: um campo por equipa (sem duas cores a competir), tamanho = xG. */
export function Remates({ detail }: { detail: MatchDetail }) {
  const shots = detail.shots ?? [];
  const pitch = (side: Side) => {
    const own = shots.filter((s) => s.side === side);
    const team = side === "home" ? detail.match.home : detail.match.away;
    const xg = own.reduce((sum, s) => sum + (s.xg ?? 0), 0);
    const goals = own.filter((s) => s.outcome === "goal").length;
    const summary = `${team.shortName}: ${own.length} remates, ${goals} ${goals === 1 ? "golo" : "golos"}${own.some((s) => s.xg !== null) ? `, ${formatDecimal(xg, 2)} xG` : ""}.`;
    return (
      <figure key={side} className="rounded-lg border border-linha bg-superficie p-3">
        <figcaption className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Escudo team={team} size={18} />
          {summary}
        </figcaption>
        <svg viewBox="50 0 50 100" className="w-full" role="img" aria-label={`Mapa de remates. ${summary}`}>
          <rect x="50" y="0" width="50" height="100" fill="var(--superficie-2)" />
          <g fill="none" stroke="var(--linha-forte)" strokeWidth="0.4">
            <rect x="50" y="0" width="50" height="100" />
            <rect x="83" y="20" width="17" height="60" />
            <rect x="94.5" y="37" width="5.5" height="26" />
            <path d="M50 40a10 10 0 0 1 0 20" />
          </g>
          {own.map((s: Shot, i) => {
            const r = 1.2 + (s.xg ?? 0.05) * 5;
            return (
              <circle
                key={i}
                cx={s.x}
                cy={s.y}
                r={r}
                fill={s.outcome === "goal" ? "var(--dado)" : "none"}
                stroke={s.outcome === "goal" ? "var(--superficie)" : "var(--dado)"}
                strokeWidth={s.outcome === "goal" ? 0.5 : 0.45}
                opacity={s.outcome === "blocked" ? 0.55 : 1}
              >
                <title>{`${s.minute ?? "?"}' · ${s.player?.name ?? "Remate"} · ${s.outcome === "goal" ? "golo" : s.outcome === "on_target" ? "à baliza" : s.outcome === "blocked" ? "bloqueado" : s.outcome === "post" ? "poste" : "para fora"}${s.xg !== null ? ` · xG ${formatDecimal(s.xg, 2)}` : ""}`}</title>
              </circle>
            );
          })}
        </svg>
      </figure>
    );
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">{(["home", "away"] as const).map(pitch)}</div>
      <p className="text-xs text-texto-2">Círculo cheio: golo. Círculo vazio: remate sem golo (mais claro se bloqueado). Quanto maior o círculo, maior a probabilidade de golo (xG).</p>
    </div>
  );
}

export function ConfrontoDireto({ match, games, timeZone }: { match: Match; games: Match[]; timeZone: string }) {
  let homeWins = 0;
  let awayWins = 0;
  let draws = 0;
  for (const g of games) {
    if (g.winner === "draw") draws += 1;
    else if ((g.winner === "home" ? g.home.id : g.away.id) === match.home.id) homeWins += 1;
    else if (g.winner) awayWins += 1;
  }
  return (
    <div className="space-y-3">
      <p className="grid grid-cols-3 rounded-lg border border-linha bg-superficie p-3 text-center text-sm">
        <span>
          <strong className="block text-xl">{homeWins}</strong>
          {match.home.shortName}
        </span>
        <span>
          <strong className="block text-xl">{draws}</strong>
          Empates
        </span>
        <span>
          <strong className="block text-xl">{awayWins}</strong>
          {match.away.shortName}
        </span>
      </p>
      <ul className="divide-y divide-linha rounded-lg border border-linha bg-superficie">
        {games.map((g) => (
          <li key={g.id}>
            <Link href={`/jogo/${g.slug}`} className="flex min-h-12 items-center gap-3 px-3 text-sm hover:bg-superficie-2">
              <span className="w-20 shrink-0 text-xs text-texto-2">{g.kickoff ? formatShortDate(dayKey(g.kickoff, timeZone)) : ""}</span>
              <span className="min-w-0 flex-1 truncate">
                {g.home.shortName} {g.score ? `${g.score.home}–${g.score.away}` : "–"} {g.away.shortName}
              </span>
              <span className="hidden text-xs text-texto-2 sm:inline">{g.competition.shortName}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
