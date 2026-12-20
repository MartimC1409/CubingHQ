import type { Metadata } from "next";
import { ListaFavoritos } from "@/components/listas/ListaFavoritos";

export const metadata: Metadata = { title: "Favoritos" };

export default function FavoritosPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <h1 className="text-xl font-semibold">Favoritos</h1>
      <ListaFavoritos />
    </div>
  );
}
