import Link from "next/link";
import { hasScoreToShow, isLive, liveClockLabel, STATUS_INFO } from "@/domain/status";
import { dayKey, formatShortDate, formatTime } from "@/domain/time";
import { TRUST_LABEL } from "@/domain/trust";
import type { Match } from "@/domain/types";
import { Escudo } from "@/components/Escudo";

/** Lista compacta de jogos (páginas de equipa e competição), servida pelo servidor. */
export function ListaSimplesJogos({ matches, timeZone, showCompetition = false }: { matches: Match[]; timeZone: string; showCompetition?: boolean }) {
  if (matches.length === 0) return <p className="rounded-lg border border-dashed border-linha-forte p-4 text-sm text-texto-2">Sem jogos.</p>;
  return (
    <ul className="divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-superficie">
      {matches.map((m) => {
        const live = isLive(m.status);
        const when = m.kickoff ? `${formatShortDate(dayKey(m.kickoff, timeZone)).slice(0, 5)}${m.kickoffTimeKnown ? ` ${formatTime(m.kickoff, timeZone)}` : ""}` : "Sem data";
        return (
          <li key={m.id}>
            <Link href={`/jogo/${m.slug}`} prefetch={false} className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm hover:bg-superficie-2">
              <span className={`w-20 shrink-0 text-xs ${live ? "font-semibold text-ao-vivo" : "text-texto-2"}`}>
                {live ? liveClockLabel(m) : m.status === "scheduled" || m.status === "finished" ? when : STATUS_INFO[m.status].label}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <Escudo team={m.home} size={16} />
                <span className={`truncate ${m.winner === "home" ? "font-semibold" : ""}`}>{m.home.shortName}</span>
                <span className="shrink-0 font-semibold">{hasScoreToShow(m) && m.score ? `${m.score.home}–${m.score.away}` : "–"}</span>
                <span className={`truncate ${m.winner === "away" ? "font-semibold" : ""}`}>{m.away.shortName}</span>
                <Escudo team={m.away} size={16} />
              </span>
              {m.trust && m.trust !== "oficial" ? <span className="hidden shrink-0 text-xs text-texto-2 sm:inline">{TRUST_LABEL[m.trust]}</span> : null}
              {showCompetition ? <span className="hidden shrink-0 text-xs text-texto-2 md:inline">{m.competition.shortName}</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
