"use client";

import { useState, type ReactNode } from "react";

export interface Vista {
  id: string;
  label: string;
  content: ReactNode;
}

export const chip = (active: boolean) =>
  `inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-sm ${active ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie text-texto"}`;

/**
 * Escolha entre vistas já desenhadas no servidor (geral, casa, fora, forma): a troca é
 * instantânea e não faz novo pedido. Com uma só vista, mostra-a sem botões.
 */
export function Vistas({ vistas, label }: { vistas: Vista[]; label: string }) {
  const [active, setActive] = useState(vistas[0]?.id ?? "");
  if (vistas.length < 2) return <>{vistas[0]?.content ?? null}</>;
  return (
    <div>
      <div role="group" aria-label={label} className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
        {vistas.map((v) => (
          <button key={v.id} type="button" aria-pressed={v.id === active} onClick={() => setActive(v.id)} className={chip(v.id === active)}>
            {v.label}
          </button>
        ))}
      </div>
      {vistas.map((v) => (
        <div key={v.id} hidden={v.id !== active}>
          {v.content}
        </div>
      ))}
    </div>
  );
}
