import Link from "next/link";
import { Escudo } from "@/components/Escudo";
import { Rating } from "@/components/Rating";
import { POSITION_LABEL } from "@/config/estatisticas";
import type { CompetitionStats } from "@/data/tipos";
import { TEAM_OF_THE_ROUND, type TeamOfTheRound } from "@/domain/rankings";
import type { PositionGroup } from "@/domain/types";

const LINES: { position: PositionGroup; label: string }[] = [
  { position: "A", label: "Avançados" },
  { position: "M", label: "Médios" },
  { position: "D", label: "Defesas" },
  { position: "G", label: "Guarda-redes" },
];

const UNAVAILABLE: Record<Extract<TeamOfTheRound, { status: "indisponivel" }>["reason"], string> = {
  sem_ratings: "Sem ratings nesta jornada: a fonte não deu os números dos jogadores.",
  tipos: "Os jogos desta jornada têm ratings de tipos diferentes (da fonte e nosso), que não se comparam.",
  jogadores: "Não há jogadores com rating suficientes em todas as posições para fazer um onze.",
};

const formation = `${TEAM_OF_THE_ROUND.formation.D}-${TEAM_OF_THE_ROUND.formation.M}-${TEAM_OF_THE_ROUND.formation.A}`;

/** Onze da jornada: melhores ratings por posição, com navegação entre jornadas fechadas. */
export function OnzeJornada({ rounds, selected, hrefFor }: { rounds: CompetitionStats["rounds"]; selected: string; hrefFor: (key: string) => string }) {
  const index = Math.max(0, rounds.findIndex((r) => r.key === selected));
  const round = rounds[index]!;
  const previous = rounds[index - 1] ?? null;
  const next = rounds[index + 1] ?? null;
  const onze = round.onze;
  const step = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-linha bg-superficie text-lg";
  return (
    <div className="space-y-3">
      <nav aria-label="Escolher jornada do onze" className="flex items-center justify-between gap-2">
        {previous ? (
          <Link href={hrefFor(previous.key)} scroll={false} className={step} aria-label={`Onze anterior: ${previous.label}`}>
            ‹
          </Link>
        ) : (
          <span className="min-w-11" />
        )}
        <h3 className="text-center text-sm font-semibold" aria-live="polite">
          {round.label}
        </h3>
        {next ? (
          <Link href={hrefFor(next.key)} scroll={false} className={step} aria-label={`Onze seguinte: ${next.label}`}>
            ›
          </Link>
        ) : (
          <span className="min-w-11" />
        )}
      </nav>
      {onze.status === "indisponivel" ? (
        <p className="rounded-lg border border-dashed border-linha-forte p-4 text-sm text-texto-2">{UNAVAILABLE[onze.reason]}</p>
      ) : (
        <>
          <div className="space-y-4 rounded-lg border border-linha bg-superficie p-3">
            {LINES.map(({ position, label }) => {
              const players = onze.players.filter((p) => p.position === position);
              return (
                <ul key={position} aria-label={label} className="flex justify-center gap-2">
                  {players.map(({ appearance: a }) => (
                    <li key={`${a.player.id}-${a.match.id}`} className="flex w-[5.25rem] min-w-0 flex-col items-center gap-1 text-center">
                      <span className="flex items-center gap-1">
                        <Escudo team={a.team} size={16} />
                        <Rating rating={a.rating} />
                      </span>
                      {a.player.slug ? (
                        <Link href={`/jogador/${a.player.slug}`} className="w-full truncate text-xs font-medium hover:underline">
                          {a.player.shortName ?? a.player.name}
                        </Link>
                      ) : (
                        <span className="w-full truncate text-xs font-medium">{a.player.shortName ?? a.player.name}</span>
                      )}
                      <span className="sr-only">
                        {POSITION_LABEL[position].long}, {a.team.name}
                      </span>
                      <span className="text-[11px] text-texto-2">
                        {a.side === "home" ? "vs" : "em"} {a.opponent.shortName}
                      </span>
                    </li>
                  ))}
                </ul>
              );
            })}
          </div>
          <p className="text-xs text-texto-2">
            Melhores ratings por posição num {formation}, entre os jogadores com {TEAM_OF_THE_ROUND.minMinutes} minutos ou mais.{" "}
            {onze.kind === "fornecedor" ? "Rating da fonte." : `Rating Relvado ${onze.formulaVersion ?? ""}`.trim() + "."}
          </p>
        </>
      )}
    </div>
  );
}
