import { CircleAlert } from "lucide-react";
import type { CompareWarning } from "@/domain/comparar";

export function Avisos({ warnings }: { warnings: CompareWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <section aria-labelledby="avisos-comparacao" className="rounded-lg border border-linha-forte bg-superficie-2 p-3">
      <h2 id="avisos-comparacao" className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <CircleAlert size={16} aria-hidden="true" />
        Comparação pouco justa
      </h2>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {warnings.map((w) => (
          <li key={w.kind}>{w.text}</li>
        ))}
      </ul>
    </section>
  );
}

/** Legenda das séries: a cor marca a identidade; o nome está sempre escrito. */
export function Legenda({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Legenda">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block size-3 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
