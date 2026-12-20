"use client";

import { useState } from "react";
import { TEAM_STAT_GROUPS } from "@/config/estatisticas";
import { formatDecimal } from "@/domain/formato";
import type { StatPeriod, TeamMatchStats } from "@/domain/types";

const PERIOD_LABEL: Record<StatPeriod, string> = { total: "Total", "1H": "1.ª parte", "2H": "2.ª parte" };

function show(value: number | null | undefined, unit?: "%", decimals = 0): string {
  if (value === null || value === undefined) return "–";
  return `${decimals > 0 ? formatDecimal(value, decimals) : value}${unit ?? ""}`;
}

/**
 * Estatísticas de equipa. Cada linha tem os dois números em texto; a barra é só apoio visual
 * (a equipa com o valor mais alto fica com a cor de dado, a outra a cinzento).
 * Uma estatística desconhecida não aparece: nunca se mostra 0 por omissão.
 */
export function Estatisticas({ stats, homeName, awayName }: { stats: TeamMatchStats[]; homeName: string; awayName: string }) {
  const [period, setPeriod] = useState<StatPeriod>("total");
  const current = stats.find((s) => s.period === period) ?? stats[0];
  if (!current) return null;
  return (
    <div className="space-y-4">
      {stats.length > 1 ? (
        <div role="group" aria-label="Período" className="flex gap-2">
          {stats.map((s) => (
            <button
              key={s.period}
              type="button"
              aria-pressed={s.period === period}
              onClick={() => setPeriod(s.period)}
              className={`min-h-9 rounded-full border px-3 text-sm ${s.period === period ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`}
            >
              {PERIOD_LABEL[s.period]}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex justify-between text-sm font-semibold">
        <span>{homeName}</span>
        <span>{awayName}</span>
      </div>
      {TEAM_STAT_GROUPS.map((group) => {
        const rows = group.stats.filter((s) => current.home[s.key] !== undefined || current.away[s.key] !== undefined);
        if (rows.length === 0) return null;
        return (
          <section key={group.title} aria-labelledby={`grupo-${group.title}`} className="rounded-lg border border-linha bg-superficie p-3">
            <h3 id={`grupo-${group.title}`} className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-2">
              {group.title}
            </h3>
            <dl className="space-y-3">
              {rows.map((s) => {
                const h = current.home[s.key] ?? null;
                const a = current.away[s.key] ?? null;
                const decimals = s.key === "xg" ? 2 : 0;
                const total = (h ?? 0) + (a ?? 0);
                const hShare = total > 0 ? ((h ?? 0) / total) * 100 : 50;
                const lead: "home" | "away" | "draw" = h === null || a === null || h === a ? "draw" : h > a ? "home" : "away";
                return (
                  <div key={s.key}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <dd className={`w-14 ${lead === "home" ? "font-semibold" : ""}`}>{show(h, s.unit, decimals)}</dd>
                      <dt className="flex-1 text-center text-texto-2">{s.label}</dt>
                      <dd className={`w-14 text-right ${lead === "away" ? "font-semibold" : ""}`}>{show(a, s.unit, decimals)}</dd>
                    </div>
                    {h !== null && a !== null ? (
                      <div aria-hidden="true" className="mt-1 flex h-1.5 gap-0.5">
                        <span className="flex flex-1 justify-end overflow-hidden rounded-l-full bg-superficie-2">
                          <span className={`h-full rounded-l-full ${lead === "home" ? "bg-dado" : "bg-dado-outro"}`} style={{ width: `${hShare}%` }} />
                        </span>
                        <span className="flex flex-1 overflow-hidden rounded-r-full bg-superficie-2">
                          <span className={`h-full rounded-r-full ${lead === "away" ? "bg-dado" : "bg-dado-outro"}`} style={{ width: `${100 - hShare}%` }} />
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
