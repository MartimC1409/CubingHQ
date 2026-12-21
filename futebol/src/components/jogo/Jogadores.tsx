"use client";

import Link from "next/link";
import { useState } from "react";
import { PLAYER_STAT_COLUMNS } from "@/config/estatisticas";
import type { PlayerMatchStats, PlayerStatKey } from "@/domain/types";
import { Rating } from "@/components/Rating";

type SortKey = PlayerStatKey | "rating";

/** Tabela de jogadores ordenável; a primeira coluna fica fixa ao deslizar. */
export function Jogadores({ players, homeName, awayName }: { players: PlayerMatchStats[]; homeName: string; awayName: string }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "rating", desc: true });
  const [side, setSide] = useState<"all" | "home" | "away">("all");
  const value = (p: PlayerMatchStats, key: SortKey) => (key === "rating" ? (p.rating?.value ?? null) : (p.stats[key] ?? null));
  const rows = players
    .filter((p) => side === "all" || p.side === side)
    .sort((a, b) => {
      const va = value(a, sort.key);
      const vb = value(b, sort.key);
      if (va === null && vb === null) return a.player.name.localeCompare(b.player.name, "pt");
      if (va === null) return 1;
      if (vb === null) return -1;
      return sort.desc ? vb - va : va - vb;
    });
  const columns = PLAYER_STAT_COLUMNS.filter((c) => players.some((p) => p.stats[c.key] !== null && p.stats[c.key] !== undefined));
  const header = (key: SortKey, label: string, title: string) => {
    const active = sort.key === key;
    return (
      <th scope="col" aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"} className="px-1 py-2 text-center font-medium">
        <button type="button" title={title} onClick={() => setSort({ key, desc: active ? !sort.desc : true })} className={`min-h-9 w-full px-1 ${active ? "font-semibold text-destaque" : ""}`}>
          {label}
        </button>
      </th>
    );
  };
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Equipa" className="flex gap-2">
        {(
          [
            ["all", "Ambas"],
            ["home", homeName],
            ["away", awayName],
          ] as const
        ).map(([v, label]) => (
          <button key={v} type="button" aria-pressed={side === v} onClick={() => setSide(v)} className={`min-h-9 rounded-full border px-3 text-sm ${side === v ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="relative overflow-x-auto rounded-lg border border-linha bg-superficie">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Estatísticas dos jogadores (ordenáveis)</caption>
          <thead className="text-xs text-texto-2">
            <tr className="border-b border-linha">
              <th scope="col" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left font-medium">
                Jogador
              </th>
              {columns.map((c) => header(c.key, c.short, c.label))}
              {header("rating", "Rating", "Rating")}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={`${p.side}-${p.player.id}`} className="border-b border-linha last:border-b-0">
                <th scope="row" className="sticky left-0 z-10 max-w-40 truncate bg-superficie px-3 py-2 text-left font-normal">
                  {p.player.slug ? (
                    <Link href={`/jogador/${p.player.slug}`} className="hover:underline">
                      {p.player.name}
                    </Link>
                  ) : (
                    p.player.name
                  )}
                  <span className="block text-xs text-texto-2">{p.side === "home" ? homeName : awayName}</span>
                </th>
                {columns.map((c) => (
                  <td key={c.key} className="px-1 py-2 text-center">
                    {p.stats[c.key] ?? "–"}
                  </td>
                ))}
                <td className="px-2 py-2 text-center">
                  <Rating rating={p.rating} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-texto-2">
        «–»: sem dado. Rating só a partir de 15 minutos em campo.{" "}
        {players.some((p) => p.rating?.kind === "proprio") ? (
          <>
            Rating calculado por nós (a fonte não o dá):{" "}
            <Link href="/como-calculamos" className="underline">
              como calculamos
            </Link>
            .
          </>
        ) : null}
      </p>
    </div>
  );
}
