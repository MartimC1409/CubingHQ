"use client";

import { Link2 } from "lucide-react";
import { useState } from "react";

/** Copia o endereço da comparação (o endereço já tem tudo: jogadores, competições, modo). */
export function CopiarLigacao() {
  const [state, setState] = useState<"inicio" | "copiada" | "erro">("inicio");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setState("copiada");
          window.setTimeout(() => setState("inicio"), 2500);
        } catch {
          // Sem acesso à área de transferência: o endereço na barra do browser é a ligação.
          setState("erro");
        }
      }}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-linha bg-superficie px-4 text-sm"
    >
      <Link2 size={16} aria-hidden="true" />
      <span aria-live="polite">{state === "copiada" ? "Ligação copiada" : state === "erro" ? "Não deu para copiar: usa o endereço da página" : "Copiar ligação"}</span>
    </button>
  );
}
