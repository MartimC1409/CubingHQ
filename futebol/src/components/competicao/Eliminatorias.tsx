import Link from "next/link";
import { Escudo } from "@/components/Escudo";
import type { KnockoutRound, KnockoutTie } from "@/domain/eliminatorias";
import { hasScoreToShow, isLive, liveClockLabel, STATUS_INFO } from "@/domain/status";
import { dayKey, formatShortDate, formatTime } from "@/domain/time";
import type { Match, TeamRef } from "@/domain/types";

function when(m: Match, timeZone: string): string {
  if (m.status !== "scheduled" && m.status !== "time_tbd") return STATUS_INFO[m.status].label.toLowerCase();
  if (!m.kickoff) return "sem data";
  return `${formatShortDate(dayKey(m.kickoff, timeZone)).slice(0, 5)}${m.kickoffTimeKnown ? ` ${formatTime(m.kickoff, timeZone)}` : ""}`;
}

const legName = (tie: KnockoutTie, m: Match, i: number) => (tie.legs.length > 1 || (m.leg ?? 0) > 1 ? `${m.leg ?? i + 1}.ª mão` : "Jogo");

/** Golos de uma equipa num jogo, quando há resultado para mostrar. */
function goalsOf(m: Match, team: TeamRef): number | null {
  if (!m.score || !hasScoreToShow(m)) return null;
  return m.home.id === team.id ? m.score.home : m.score.away;
}

function penaltiesOf(m: Match, team: TeamRef): number | null {
  if (!m.penalties) return null;
  return m.home.id === team.id ? m.penalties.home : m.penalties.away;
}

/** Frase que diz quem passou e como (ou quando se joga). */
function outcome(tie: KnockoutTie, final: boolean, timeZone: string): { text: string; live: boolean } {
  const live = tie.legs.find((m) => isLive(m.status));
  if (live) return { text: `${legName(tie, live, tie.legs.indexOf(live))} a decorrer · ${liveClockLabel(live)}`, live: true };
  if (tie.state === "terminada" && tie.winner) {
    const verb = final ? "vence" : "segue em frente";
    const w = tie.winner;
    const wFirst = w.id === tie.teams[0].id;
    const how =
      tie.decidedBy === "penaltis" && tie.penalties
        ? ` nos penáltis (${wFirst ? tie.penalties.home : tie.penalties.away}–${wFirst ? tie.penalties.away : tie.penalties.home})`
        : tie.decidedBy === "prolongamento"
          ? " após prolongamento"
          : tie.decidedBy === "secretaria"
            ? " (decidido na secretaria)"
            : "";
    return { text: `${w.shortName} ${verb}${how}`, live: false };
  }
  if (tie.state === "terminada") return { text: "Eliminatória terminada, sem vencedor conhecido", live: false };
  const next = tie.legs.find((m) => goalsOf(m, tie.teams[0]) === null) ?? null;
  if (next) return { text: `${legName(tie, next, tie.legs.indexOf(next))}: ${when(next, timeZone)}`, live: false };
  return { text: "Por jogar", live: false };
}

function Eliminatoria({ tie, final, legsShown, timeZone }: { tie: KnockoutTie; final: boolean; legsShown: number; timeZone: string }) {
  const [a, b] = tie.teams;
  const result = outcome(tie, final, timeZone);
  const twoLegs = legsShown > 1;
  const cell = "w-7 px-1 py-1.5 text-center tabular-nums";
  return (
    <article className="rounded-lg border border-linha bg-superficie text-sm" aria-label={`${a.name} contra ${b.name}`}>
      <table className="w-full border-collapse">
        <caption className="sr-only">
          {tie.round}: {a.name} contra {b.name}
        </caption>
        {twoLegs ? (
          <thead className="text-[11px] text-texto-2">
            <tr>
              <th scope="col" className="px-2 pt-1.5 text-left font-normal">
                <span className="sr-only">Equipa</span>
              </th>
              {Array.from({ length: legsShown }, (_, i) => (
                <th key={i} scope="col" className={`${cell} pb-0 font-normal`}>
                  <abbr title={`${i + 1}.ª mão`}>{i + 1}.ª</abbr>
                </th>
              ))}
              <th scope="col" className={`${cell} pb-0 font-normal`}>
                <abbr title="Resultado agregado">Agr.</abbr>
              </th>
            </tr>
          </thead>
        ) : null}
        <tbody>
          {tie.teams.map((team, i) => {
            const won = tie.winner?.id === team.id;
            const lost = tie.winner !== null && !won;
            const agg = tie.aggregate ? (i === 0 ? tie.aggregate.home : tie.aggregate.away) : null;
            return (
              <tr key={team.id} className={lost ? "text-texto-2" : ""}>
                <th scope="row" className="max-w-0 px-2 py-1.5 text-left font-normal">
                  <Link href={`/equipa/${team.slug}`} className={`flex min-w-0 items-center gap-2 hover:underline ${won ? "font-semibold" : ""}`}>
                    <Escudo team={team} size={16} />
                    <span className="truncate">{team.shortName}</span>
                    {won ? <span className="sr-only"> (apurado)</span> : null}
                  </Link>
                </th>
                {twoLegs ? (
                  <>
                    {Array.from({ length: legsShown }, (_, l) => {
                      const leg = tie.legs[l];
                      const g = leg ? goalsOf(leg, team) : null;
                      return (
                        <td key={l} className={`${cell} ${leg && isLive(leg.status) ? "text-ao-vivo" : "text-texto-2"}`}>
                          {g ?? "–"}
                        </td>
                      );
                    })}
                    <td className={`${cell} font-semibold`}>{agg ?? "–"}</td>
                  </>
                ) : (
                  <td className={`${cell} font-semibold ${tie.legs[0] && isLive(tie.legs[0].status) ? "text-ao-vivo" : ""}`}>
                    {tie.legs[0] ? (goalsOf(tie.legs[0], team) ?? "–") : "–"}
                    {tie.legs[0] && penaltiesOf(tie.legs[0], team) !== null ? (
                      <span className="ml-0.5 text-xs font-normal text-texto-2">({penaltiesOf(tie.legs[0], team)})</span>
                    ) : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-x-2 border-t border-linha px-2 py-1 text-xs">
        <p className={`grow ${result.live ? "font-semibold text-ao-vivo" : "text-texto-2"}`}>{result.text}</p>
        <span className="ml-auto flex gap-3">
          {tie.legs.map((m, i) => (
            <Link key={m.id} href={`/jogo/${m.slug}`} prefetch={false} className="inline-flex min-h-6 items-center text-destaque underline-offset-2 hover:underline">
              {legName(tie, m, i)}
              <span className="sr-only">
                : {m.home.shortName} contra {m.away.shortName}
              </span>
            </Link>
          ))}
        </span>
      </div>
    </article>
  );
}

/**
 * Árvore das eliminatórias: uma coluna por ronda, com as eliminatórias alinhadas com as da
 * ronda seguinte. Em ecrãs estreitos desliza na horizontal.
 */
export function Eliminatorias({ rounds, timeZone }: { rounds: KnockoutRound[]; timeZone: string }) {
  return (
    <div className="space-y-2">
      <div role="region" aria-label="Árvore das eliminatórias" tabIndex={0} className="relative -mx-4 overflow-x-auto px-4 pb-2 focus-visible:outline-2">
        <ol className="flex min-w-max items-stretch gap-3">
          {rounds.map((round, r) => {
            const final = r === rounds.length - 1 && round.ties.length === 1 && round.name.trim().toLowerCase() === "final";
            const legsShown = Math.max(1, ...round.ties.map((t) => t.legs.length));
            return (
              <li key={round.name} className="flex w-64 shrink-0 flex-col">
                <h3 className="mb-2 text-sm font-semibold">{round.name}</h3>
                <ol className="flex flex-1 flex-col justify-around gap-3">
                  {round.ties.map((tie) => (
                    <li key={tie.id}>
                      <Eliminatoria tie={tie} final={final} legsShown={legsShown} timeZone={timeZone} />
                    </li>
                  ))}
                </ol>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="text-xs text-texto-2">Cada ronda aparece quando os adversários forem conhecidos. O resultado agregado soma o prolongamento; os penáltis contam à parte.</p>
    </div>
  );
}
