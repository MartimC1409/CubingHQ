"use client";

import { Star } from "lucide-react";
import { useFavorites, type FavoriteItem } from "@/lib/preferencias";

export function BotaoSeguir({ item }: { item: FavoriteItem }) {
  const { isFavorite, toggle } = useFavorites();
  const on = isFavorite(item.type, item.id);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => toggle(item)}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium ${on ? "border-destaque bg-destaque-fundo text-destaque" : "border-linha bg-superficie"}`}
    >
      <Star size={16} aria-hidden="true" className={on ? "fill-destaque" : ""} />
      {on ? "A seguir" : "Seguir"}
    </button>
  );
}
