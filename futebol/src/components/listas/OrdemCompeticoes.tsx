"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { effectiveOrder, moveCompetition } from "@/lib/ordem";
import { useCompetitionOrder } from "@/lib/preferencias";

export interface OrderCompetition {
  id: string;
  name: string;
  group: string;
  sortOrder: number;
}

/** Escolha da ordem das competições na página inicial (secção 4: «o utilizador pode reordenar»). */
export function OrdemCompeticoes({ competitions }: { competitions: OrderCompetition[] }) {
  const [custom, setCustom] = useCompetitionOrder();
  const [announcement, setAnnouncement] = useState("");
  const byId = new Map(competitions.map((c) => [c.id, c]));
  const order = effectiveOrder(competitions, custom);

  const move = (id: string, delta: -1 | 1) => {
    const next = moveCompetition(order, id, delta);
    if (next.join() === order.join()) return;
    setCustom(next);
    setAnnouncement(`${byId.get(id)?.name ?? "Competição"} passou para ${next.indexOf(id) + 1}.º lugar.`);
  };

  const icon = "inline-flex size-11 items-center justify-center rounded-md border border-linha bg-superficie aria-disabled:opacity-40";
  return (
    <section aria-labelledby="ordem-competicoes" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="ordem-competicoes" className="text-sm font-semibold">
          Ordem das competições
        </h2>
        {custom ? (
          <button
            type="button"
            onClick={() => {
              setCustom(null);
              setAnnouncement("Ordem por omissão reposta.");
            }}
            className="min-h-9 text-xs text-texto-2 underline-offset-2 hover:underline"
          >
            Repor ordem por omissão
          </button>
        ) : null}
      </div>
      <p className="text-xs text-texto-2">
        Os jogos de hoje aparecem por esta ordem, depois dos teus favoritos. Por omissão: Portugal por escalão, competições europeias, as cinco grandes ligas e o resto. Fica guardada só neste
        dispositivo.
      </p>
      <ol className="divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-superficie" aria-label="Competições, pela ordem da página inicial">
        {order.map((id, i) => {
          const c = byId.get(id);
          if (!c) return null;
          return (
            <li key={id} className="flex items-center gap-2 py-1 pl-3 pr-1">
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-texto-2" aria-hidden="true">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{c.name}</span>
                <span className="block truncate text-xs text-texto-2">{c.group}</span>
              </span>
              <button type="button" aria-label={`Subir ${c.name}`} aria-disabled={i === 0} onClick={() => move(id, -1)} className={icon}>
                <ArrowUp size={16} aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Descer ${c.name}`} aria-disabled={i === order.length - 1} onClick={() => move(id, 1)} className={icon}>
                <ArrowDown size={16} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
