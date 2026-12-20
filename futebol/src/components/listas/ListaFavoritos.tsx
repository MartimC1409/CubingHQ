"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { useFavorites, type FavoriteItem } from "@/lib/preferencias";

const SECTIONS: { type: FavoriteItem["type"]; title: string; href: (slug: string) => string }[] = [
  { type: "team", title: "Equipas", href: (s) => `/equipa/${s}` },
  { type: "competition", title: "Competições", href: (s) => `/competicao/${s}` },
  { type: "match", title: "Jogos", href: (s) => `/jogo/${s}` },
];

/** Favoritos guardados neste dispositivo; funcionam sem conta. */
export function ListaFavoritos() {
  const { favorites, toggle } = useFavorites();
  if (favorites.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-linha-forte bg-superficie p-6 text-sm">
        <p className="font-medium">Ainda não segues nada.</p>
        <p className="mt-2 text-texto-2">Toca na estrela de um jogo ou em «Seguir» na página de uma equipa. Os favoritos ficam guardados neste dispositivo, sem precisares de conta.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {SECTIONS.map(({ type, title, href }) => {
        const items = favorites.filter((f) => f.type === type);
        if (items.length === 0) return null;
        return (
          <section key={type} aria-labelledby={`fav-${type}`}>
            <h2 id={`fav-${type}`} className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-2">
              {title}
            </h2>
            <ul className="divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-superficie">
              {items.map((f) => (
                <li key={f.id} className="flex items-center">
                  <Link href={href(f.slug)} className="flex min-h-12 flex-1 items-center px-3 text-sm hover:bg-superficie-2">
                    {f.name}
                  </Link>
                  <button type="button" onClick={() => toggle(f)} aria-label={`Deixar de seguir ${f.name}`} className="flex size-11 items-center justify-center text-destaque">
                    <Star size={18} aria-hidden="true" className="fill-destaque" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-xs text-texto-2">Guardados neste dispositivo. Quando houver contas, ficam sincronizados ao entrar.</p>
    </div>
  );
}
