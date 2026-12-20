import type { Metadata } from "next";

export const metadata: Metadata = { title: "Notícias" };

/** Sem fontes verificadas ainda não há notícias: não se inventa nenhuma, nem em demonstração. */
export default function NoticiasPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <h1 className="text-xl font-semibold">Notícias</h1>
      <div className="rounded-lg border border-dashed border-linha-forte bg-superficie p-6 text-sm">
        <p className="font-medium">Ainda não há notícias.</p>
        <p className="mt-2 text-texto-2">
          As notícias chegam de feeds RSS públicos de jornais desportivos: só o título, a fonte, a hora, um excerto curto e a ligação para o artigo original.
          As fontes estão por verificar e ativar (ver docs/FONTES-NOTICIAS.md). Nada aqui é inventado.
        </p>
      </div>
    </div>
  );
}
