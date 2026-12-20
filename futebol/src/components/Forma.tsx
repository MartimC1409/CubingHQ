import type { FormResult } from "@/domain/types";

const STYLE: Record<FormResult, { className: string; label: string }> = {
  V: { className: "bg-vitoria", label: "vitória" },
  E: { className: "bg-empate", label: "empate" },
  D: { className: "bg-derrota", label: "derrota" },
};

/** Forma recente: letra sempre visível (a cor nunca é a única pista). Do mais antigo ao mais recente. */
export function Forma({ results }: { results: FormResult[] }) {
  if (results.length === 0) return <span className="text-xs text-texto-2">Sem jogos</span>;
  return (
    <span role="img" className="inline-flex gap-1" aria-label={`Forma: ${results.map((r) => STYLE[r].label).join(", ")}`}>
      {results.map((r, i) => (
        <span key={i} aria-hidden="true" className={`${STYLE[r].className} inline-flex size-5 items-center justify-center rounded text-[11px] font-bold text-white`}>
          {r}
        </span>
      ))}
    </span>
  );
}
