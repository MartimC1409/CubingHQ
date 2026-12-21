"use client";

import { useState } from "react";
import { ListaSimplesJogos } from "@/components/listas/ListaSimplesJogos";
import type { Match } from "@/domain/types";

type Venue = "todos" | "casa" | "fora";

/** Jogos da equipa por competição, com filtro casa/fora. */
export function JogosEquipa({ teamId, matches, timeZone }: { teamId: string; matches: Match[]; timeZone: string }) {
  const [venue, setVenue] = useState<Venue>("todos");
  const filtered = matches.filter((m) => venue === "todos" || (venue === "casa" ? m.home.id === teamId : m.away.id === teamId));
  const competitions = [...new Map(filtered.map((m) => [m.competition.id, m.competition])).values()];
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Local dos jogos" className="flex gap-2">
        {(
          [
            ["todos", "Todos"],
            ["casa", "Em casa"],
            ["fora", "Fora"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={venue === v}
            onClick={() => setVenue(v)}
            className={`min-h-11 rounded-full border px-4 text-sm ${venue === v ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {competitions.length === 0 ? <p className="text-sm text-texto-2">Sem jogos.</p> : null}
      {competitions.map((c) => (
        <section key={c.id} aria-label={c.name}>
          <h3 className="mb-2 text-sm font-semibold">{c.name}</h3>
          <ListaSimplesJogos matches={filtered.filter((m) => m.competition.id === c.id)} timeZone={timeZone} />
        </section>
      ))}
    </div>
  );
}
