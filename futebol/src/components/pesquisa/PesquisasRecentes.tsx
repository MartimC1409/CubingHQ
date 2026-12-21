"use client";

import Link from "next/link";
import { useEffect } from "react";
import { addRecentSearch } from "@/lib/pesquisa";
import { KEYS, readStringList, useRecentSearches, writePreference } from "@/lib/preferencias";

/** Guarda neste dispositivo a pesquisa feita na página /pesquisa (também a que chega por link). */
export function GuardarPesquisa({ q }: { q: string }) {
  useEffect(() => {
    writePreference(KEYS.recentSearches, addRecentSearch(readStringList(KEYS.recentSearches), q));
  }, [q]);
  return null;
}

/** Lista das pesquisas recentes, só deste dispositivo; com um botão para as apagar. */
export function PesquisasRecentes() {
  const [recent, setRecent] = useRecentSearches();
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="pesquisas-recentes" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="pesquisas-recentes" className="text-sm font-semibold">
          Pesquisas recentes
        </h2>
        <button type="button" onClick={() => setRecent([])} className="min-h-9 text-xs text-texto-2 underline-offset-2 hover:underline">
          Limpar
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {recent.map((r) => (
          <li key={r}>
            <Link href={`/pesquisa?q=${encodeURIComponent(r)}`} className="inline-flex min-h-9 items-center rounded-full border border-linha bg-superficie px-3 text-sm hover:bg-superficie-2">
              {r}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-texto-2">Ficam só neste dispositivo e não são enviadas para lado nenhum.</p>
    </section>
  );
}
