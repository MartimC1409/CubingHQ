"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { areaName } from "@/domain/area";
import { mergeMatches } from "@/domain/atualizacao";
import { isLive, statusGroup } from "@/domain/status";
import { dayKey, formatShortDate, formatTime, relativeTime } from "@/domain/time";
import type { Competition, Match } from "@/domain/types";
import { effectiveOrder } from "@/lib/ordem";
import { KEYS, useCompetitionOrder, useFavorites, usePreference } from "@/lib/preferencias";
import { LinhaJogo } from "./LinhaJogo";

type StatusFilter = "todos" | "ao-vivo" | "terminados" | "proximos" | "favoritos";
type ScopeFilter = "todos" | Competition["scope"];

export interface CompetitionInfo {
  id: string;
  slug: string;
  name: string;
  area: string;
  scope: Competition["scope"];
  type: Competition["type"];
  sortOrder: number;
}

export interface ListaJogosProps {
  day: string;
  today: string;
  timeZone: string;
  /** Hora a que o servidor preparou a página (relógio inicial, igual no servidor e no browser). */
  renderedAt: string;
  /** Quando o sistema confirmou estes dados pela última vez (nulo sem jogos). */
  updatedAt: string | null;
  matches: Match[];
  competitions: CompetitionInfo[];
  mode: "demo" | "real";
}

const STALE_AFTER_MS = 3 * 60_000;
const POLL_MS = 30_000;
const NO_COLLAPSED: string[] = [];

export function ListaJogos(props: ListaJogosProps) {
  const { day, today, timeZone, competitions } = props;
  const [data, setData] = useState({ matches: props.matches, updatedAt: props.updatedAt });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("todos");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("todos");
  const [highlights, setHighlights] = useState<Set<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");
  const [now, setNow] = useState(() => Date.parse(props.renderedAt));
  const [collapsed, setCollapsed] = usePreference<string[]>(KEYS.collapsed, NO_COLLAPSED);
  const [noSpoilers] = usePreference<boolean>(KEYS.noSpoilers, false);
  const [revealed, setRevealed] = useState(false);
  const { isFavorite, toggle } = useFavorites();
  const announced = useRef(new Set<string>());

  const hasLive = data.matches.some((m) => isLive(m.status));

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/jogos?dia=${day}&fuso=${encodeURIComponent(timeZone)}`, { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { updatedAt: string | null; matches: Match[] };
      const result = mergeMatches(data.matches, body.matches, announced.current);
      setData({ matches: result.matches, updatedAt: body.updatedAt });
      setNow(Date.now());
      if (result.changed.length > 0) {
        setHighlights(new Set(result.changed));
        setAnnouncement(result.messages.join(". "));
        window.setTimeout(() => setHighlights(new Set()), 2600);
      }
    } catch {
      // Sem rede: fica a última versão, com a hora da última atualização visível.
    }
  }, [data.matches, day, timeZone]);

  // Só se atualiza quando há jogos ao vivo neste dia e o separador está visível.
  useEffect(() => {
    if (!hasLive || day !== today) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [hasLive, day, today, refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const compById = useMemo(() => new Map(competitions.map((c) => [c.id, c])), [competitions]);
  const [customOrder] = useCompetitionOrder();
  const rank = useMemo(() => new Map(effectiveOrder(competitions, customOrder).map((id, i) => [id, i])), [competitions, customOrder]);
  const liveCount = data.matches.filter((m) => isLive(m.status)).length;

  const visible = data.matches.filter((m) => {
    const comp = compById.get(m.competition.id);
    if (scopeFilter !== "todos" && comp?.scope !== scopeFilter) return false;
    const group = statusGroup(m.status);
    switch (statusFilter) {
      case "ao-vivo":
        return group === "live";
      case "terminados":
        return group === "finished";
      case "proximos":
        return group === "upcoming";
      case "favoritos":
        return isFavorite("match", m.id) || isFavorite("team", m.home.id) || isFavorite("team", m.away.id) || isFavorite("competition", m.competition.id);
      default:
        return true;
    }
  });

  // Ordem: competições com favoritos primeiro, depois a escolhida no perfil ou, sem escolha, a ordem
  // por omissão (Portugal, UEFA, top-5, resto).
  const groups = [...new Set(visible.map((m) => m.competition.id))]
    .map((id) => ({ comp: compById.get(id), matches: visible.filter((m) => m.competition.id === id) }))
    .sort((a, b) => {
      const favA = a.matches.some((m) => isFavorite("team", m.home.id) || isFavorite("team", m.away.id)) || isFavorite("competition", a.comp?.id ?? "");
      const favB = b.matches.some((m) => isFavorite("team", m.home.id) || isFavorite("team", m.away.id)) || isFavorite("competition", b.comp?.id ?? "");
      if (favA !== favB) return favA ? -1 : 1;
      return (rank.get(a.comp?.id ?? "") ?? 9999) - (rank.get(b.comp?.id ?? "") ?? 9999);
    });

  const updatedAt = data.updatedAt;
  const fresh = updatedAt === null || now - Date.parse(updatedAt) <= STALE_AFTER_MS;
  const scopes = (["portugal", "distrital", "internacional"] as const).filter((s) => competitions.some((c) => c.scope === s));

  const chip = (active: boolean) =>
    `inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-sm ${active ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie text-texto"}`;

  return (
    <div>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div className="space-y-2 px-4 pb-3 pt-1">
        <div role="group" aria-label="Filtrar por estado" className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {(
            [
              ["todos", "Todos"],
              ["ao-vivo", liveCount > 0 ? `Ao vivo (${liveCount})` : "Ao vivo"],
              ["terminados", "Terminados"],
              ["proximos", "Próximos"],
              ["favoritos", "Favoritos"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)} className={chip(statusFilter === value)}>
              {value === "ao-vivo" && liveCount > 0 ? <span aria-hidden="true" className="mr-1.5 inline-block size-1.5 rounded-full bg-ao-vivo" /> : null}
              {label}
            </button>
          ))}
        </div>
        {scopes.length > 1 ? (
          <div role="group" aria-label="Filtrar por âmbito" className="relative -mx-4 flex gap-2 overflow-x-auto px-4">
            {(["todos", ...scopes] as const).map((value) => (
              <button key={value} type="button" aria-pressed={scopeFilter === value} onClick={() => setScopeFilter(value)} className={chip(scopeFilter === value)}>
                {value === "todos" ? "Tudo" : value === "portugal" ? "Portugal" : value === "distrital" ? "Distritais" : "Internacional"}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-texto-2">
          <p>
            {updatedAt === null ? null : hasLive && !fresh ? (
              <span className="font-semibold text-alerta">Atualizado {relativeTime(updatedAt, now)}: os resultados ao vivo podem estar atrasados.</span>
            ) : dayKey(updatedAt, timeZone) === today ? (
              <>Atualizado às {formatTime(updatedAt, timeZone)}</>
            ) : (
              <>
                Atualizado a {formatShortDate(dayKey(updatedAt, timeZone))} às {formatTime(updatedAt, timeZone)}
              </>
            )}
            {props.mode === "demo" ? `${updatedAt === null ? "" : " · "}dados de demonstração` : null}
          </p>
          {noSpoilers ? (
            <button type="button" onClick={() => setRevealed((v) => !v)} className="min-h-9 rounded-full border border-linha px-3 text-texto">
              {revealed ? "Esconder resultados" : "Mostrar resultados"}
            </button>
          ) : null}
        </div>
      </div>

      {groups.length === 0 ? (
        <EstadoVazio filter={statusFilter} totalMatches={data.matches.length} mode={props.mode} />
      ) : (
        <div className="space-y-3 px-0 sm:px-4">
          {groups.map(({ comp, matches }) => {
            const id = comp?.id ?? matches[0]!.competition.id;
            const closed = collapsed.includes(id);
            const live = matches.filter((m) => isLive(m.status)).length;
            const headingId = `grupo-${id}`;
            return (
              <section key={id} aria-labelledby={headingId} className="overflow-hidden border-y border-linha bg-superficie sm:rounded-lg sm:border">
                <div className="flex items-center gap-2 border-b border-linha pl-3">
                  <h2 id={headingId} className="min-w-0 flex-1 py-2">
                    <Link href={`/competicao/${comp?.slug ?? matches[0]!.competition.slug}`} className="block truncate text-sm font-semibold hover:underline">
                      {comp?.name ?? matches[0]!.competition.name}
                    </Link>
                    <span className="block truncate text-xs text-texto-2">
                      {comp ? areaName(comp.area) : null}
                      {live > 0 ? <span className="font-semibold text-ao-vivo"> · {live} ao vivo</span> : null}
                    </span>
                  </h2>
                  {comp && (comp.type === "league" || comp.type === "league_cup") ? (
                    <Link href={`/competicao/${comp.slug}#classificacao`} className="flex min-h-11 items-center px-2 text-xs font-medium text-destaque hover:underline">
                      Classificação
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    aria-expanded={!closed}
                    aria-controls={`${headingId}-lista`}
                    aria-label={closed ? "Mostrar jogos" : "Esconder jogos"}
                    onClick={() => setCollapsed(closed ? collapsed.filter((c) => c !== id) : [...collapsed, id])}
                    className="flex size-11 items-center justify-center text-texto-2"
                  >
                    <ChevronDown size={18} aria-hidden="true" className={`transition-transform duration-200 ${closed ? "-rotate-90" : ""}`} />
                  </button>
                </div>
                <ul id={`${headingId}-lista`} hidden={closed}>
                  {matches.map((m) => (
                    <LinhaJogo
                      key={m.id}
                      match={m}
                      timeZone={timeZone}
                      favorite={isFavorite("match", m.id)}
                      onToggleFavorite={() => toggle({ type: "match", id: m.id, slug: m.slug, name: `${m.home.shortName} – ${m.away.shortName}` })}
                      highlight={highlights.has(m.id)}
                      hideScore={noSpoilers && !revealed}
                      fresh={fresh}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EstadoVazio({ filter, totalMatches, mode }: { filter: StatusFilter; totalMatches: number; mode: "demo" | "real" }) {
  const text =
    mode === "real" && totalMatches === 0
      ? "Sem dados disponíveis para este dia. Os dados reais ainda não estão ligados."
      : totalMatches === 0
        ? "Sem jogos neste dia nas competições que acompanhamos."
        : filter === "ao-vivo"
          ? "Nenhum jogo ao vivo neste momento."
          : filter === "favoritos"
            ? "Ainda não segues nada neste dia. Toca na estrela de um jogo para o seguir."
            : "Nenhum jogo corresponde a este filtro.";
  return (
    <div className="mx-4 rounded-lg border border-dashed border-linha-forte bg-superficie p-6 text-center text-sm text-texto-2">
      <p>{text}</p>
    </div>
  );
}
