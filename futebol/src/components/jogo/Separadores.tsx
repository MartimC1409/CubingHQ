"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface Separador {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Separadores acessíveis (setas, Início, Fim). Só aparecem os separadores com dados.
 * O separador ativo fica no endereço (#estatisticas), para se poder partilhar.
 */
export function Separadores({ tabs, live = false, label = "Secções do jogo" }: { tabs: Separador[]; live?: boolean; label?: string }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = useId();
  const router = useRouter();

  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    if (fromHash && tabs.some((t) => t.id === fromHash)) {
      const timer = window.setTimeout(() => setActive(fromHash), 0);
      return () => window.clearTimeout(timer);
    }
  }, [tabs]);

  // Jogo ao vivo: volta a pedir a página ao servidor a cada 30 s (só com o separador visível).
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [live, router]);

  const select = (id: string, focus = false) => {
    setActive(id);
    window.history.replaceState(null, "", `#${id}`);
    if (focus) refs.current[id]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const target = event.key === "ArrowRight" ? (index === last ? 0 : index + 1) : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (target === null) return;
    event.preventDefault();
    select(tabs[target]!.id, true);
  };

  return (
    <div>
      <div role="tablist" aria-label={label} className="sticky top-14 z-20 flex overflow-x-auto border-b border-linha bg-superficie">
        {tabs.map((tab, index) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[tab.id] = el;
              }}
              id={`${baseId}-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${baseId}-painel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={`min-h-11 shrink-0 border-b-2 px-4 text-sm font-medium ${selected ? "border-destaque text-destaque" : "border-transparent text-texto-2 hover:text-texto"}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`${baseId}-painel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={tab.id !== active}
          tabIndex={0}
          className="px-4 py-4 focus-visible:outline-none"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
