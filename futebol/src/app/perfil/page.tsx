import type { Metadata } from "next";
import { Suspense } from "react";
import { Preferencias } from "@/components/listas/Preferencias";
import { getTimeZone } from "@/data/fuso";

export const metadata: Metadata = { title: "Perfil" };

export default function PerfilPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <h1 className="text-xl font-semibold">Perfil</h1>
      <Suspense fallback={<div className="esqueleto h-64 rounded-lg" aria-busy="true" />}>
        <PreferenciasServidor />
      </Suspense>
      <section aria-labelledby="conta" className="rounded-lg border border-linha bg-superficie p-4 text-sm">
        <h2 id="conta" className="mb-1 font-semibold">
          Conta
        </h2>
        <p className="text-texto-2">
          Ainda não há contas (chegam na Fase 5). Tudo o que escolhes aqui e os teus favoritos ficam guardados apenas neste dispositivo. Quando houver contas, vais poder exportar e apagar todos os
          teus dados.
        </p>
      </section>
    </div>
  );
}

async function PreferenciasServidor() {
  const timeZone = await getTimeZone();
  return <Preferencias timeZone={timeZone} />;
}
