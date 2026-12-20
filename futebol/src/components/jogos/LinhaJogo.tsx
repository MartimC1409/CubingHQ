"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { STATUS_INFO, hasScoreToShow, isLive, liveClockLabel, statusGroup } from "@/domain/status";
import { formatTime } from "@/domain/time";
import { TRUST_LABEL } from "@/domain/trust";
import type { Match, Side } from "@/domain/types";
import { Escudo } from "@/components/Escudo";

export function statusText(match: Match, timeZone: string): string {
  if (isLive(match.status)) return liveClockLabel(match);
  if (match.status === "scheduled" && match.kickoff) return match.kickoffTimeKnown ? formatTime(match.kickoff, timeZone) : "A def.";
  if (match.status === "time_tbd") return "A def.";
  if (match.status === "finished") return "Fim";
  return STATUS_INFO[match.status].short || STATUS_INFO[match.status].label;
}

function extras(match: Match, hideScore: boolean): string[] {
  const out: string[] = [];
  if (!hideScore && match.halfTime && statusGroup(match.status) !== "upcoming" && match.status !== "first_half") {
    out.push(`Int. ${match.halfTime.home}–${match.halfTime.away}`);
  }
  if (!hideScore && match.decidedBy === "extra_time") out.push("Após prolongamento");
  if (!hideScore && match.penalties) out.push(`Penáltis ${match.penalties.home}–${match.penalties.away}`);
  if (!hideScore && match.aggregate) out.push(`Agregado ${match.aggregate.home}–${match.aggregate.away}`);
  if (match.leg === 1) out.push("1.ª mão");
  if (match.trust && match.trust !== "oficial") out.push(TRUST_LABEL[match.trust]);
  if (match.status === "awarded") out.push("Decidido na secretaria");
  return out;
}

function RedCards({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span role="img" className="inline-flex items-center gap-0.5" aria-label={count === 1 ? "1 cartão vermelho" : `${count} cartões vermelhos`}>
      {Array.from({ length: Math.min(count, 3) }, (_, i) => (
        <span key={i} aria-hidden="true" className="inline-block h-3 w-2 rounded-[2px] bg-derrota" />
      ))}
    </span>
  );
}

export interface LinhaJogoProps {
  match: Match;
  timeZone: string;
  favorite: boolean;
  onToggleFavorite: () => void;
  highlight: boolean;
  hideScore: boolean;
  /** Dados ao vivo frescos (menos de 3 min): só então se diz «ao vivo». */
  fresh: boolean;
}

export function LinhaJogo({ match, timeZone, favorite, onToggleFavorite, highlight, hideScore, fresh }: LinhaJogoProps) {
  const live = isLive(match.status);
  const showScore = hasScoreToShow(match) && match.score !== null;
  const status = statusText(match, timeZone);
  const info = extras(match, hideScore);
  const row = (side: Side) => {
    const team = side === "home" ? match.home : match.away;
    const won = match.winner === side;
    return (
      <div className="flex min-w-0 items-center gap-2">
        <Escudo team={team} size={18} />
        <span className={`truncate ${won ? "font-semibold" : ""}`}>{team.shortName}</span>
        {showScore ? <span className="sr-only">{hideScore ? " (resultado escondido)" : ` ${match.score![side]}`}</span> : null}
        <RedCards count={match.redCards?.[side] ?? 0} />
      </div>
    );
  };
  const score = (side: Side) => {
    if (!showScore) return null;
    if (hideScore) return <span aria-hidden="true" className="text-texto-2">•</span>;
    const value = match.score![side];
    const won = match.winner === side;
    return <span className={`${won ? "font-semibold" : ""} ${live && fresh ? "text-ao-vivo" : ""}`}>{value}</span>;
  };

  return (
    <li className={`flex items-stretch border-b border-linha last:border-b-0 ${highlight ? "golo-destaque" : ""}`}>
      <Link
        href={`/jogo/${match.slug}`}
        prefetch={false}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-3 hover:bg-superficie-2"
      >
        <span className={`w-12 shrink-0 text-center text-xs leading-tight ${live && fresh ? "font-semibold text-ao-vivo" : "text-texto-2"}`}>
          {live && fresh ? <span aria-hidden="true" className="ponto-ao-vivo mr-0.5 inline-block size-1.5 rounded-full bg-ao-vivo align-middle" /> : null}
          {live ? <span className="sr-only">Ao vivo, </span> : null}
          {status}
        </span>
        <span className="min-w-0 flex-1 space-y-1 text-sm">
          {row("home")}
          {row("away")}
          {info.length > 0 ? <span className="block truncate text-xs text-texto-2">{info.join(" · ")}</span> : null}
        </span>
        <span className="flex w-6 shrink-0 flex-col items-end gap-1 self-start pt-0.5 text-sm" aria-hidden="true">
          <span className="leading-[18px]">{score("home")}</span>
          <span className="leading-[18px]">{score("away")}</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={onToggleFavorite}
        aria-pressed={favorite}
        aria-label={favorite ? `Deixar de seguir ${match.home.shortName} – ${match.away.shortName}` : `Seguir ${match.home.shortName} – ${match.away.shortName}`}
        className="flex w-11 shrink-0 items-center justify-center text-texto-2 hover:text-destaque"
      >
        <Star size={18} aria-hidden="true" className={favorite ? "fill-destaque text-destaque" : ""} />
      </button>
    </li>
  );
}
