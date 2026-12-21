import Link from "next/link";
import { getRepository } from "@/data";
import type { Competition } from "@/domain/types";
import { NavLateral } from "./NavInferior";

const SCOPE_LABEL: Record<Competition["scope"], string> = {
  portugal: "Portugal",
  distrital: "Distritais",
  internacional: "Internacional",
};

/** Barra lateral do computador: navegação e competições. */
export async function BarraLateral() {
  const repo = await getRepository();
  const competitions = await repo.competitions();
  const scopes = (["portugal", "distrital", "internacional"] as const).filter((s) => competitions.some((c) => c.scope === s));
  return (
    <div className="sticky top-14 space-y-6 p-4">
      <NavLateral />
      {scopes.map((scope) => (
        <section key={scope} aria-labelledby={`lateral-${scope}`}>
          <h2 id={`lateral-${scope}`} className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">
            {SCOPE_LABEL[scope]}
          </h2>
          <ul>
            {competitions
              .filter((c) => c.scope === scope)
              .map((c) => (
                <li key={c.id}>
                  <Link href={`/competicao/${c.slug}`} className="flex min-h-9 items-center rounded-md px-3 text-sm text-texto hover:bg-superficie-2">
                    {c.name}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <section aria-labelledby="lateral-ferramentas">
        <h2 id="lateral-ferramentas" className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-texto-2">
          Ferramentas
        </h2>
        <ul>
          {(
            [
              ["/comparar", "Comparar"],
              ["/como-calculamos", "Como calculamos"],
            ] as const
          ).map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="flex min-h-9 items-center rounded-md px-3 text-sm text-texto hover:bg-superficie-2">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function BarraLateralEsqueleto() {
  return (
    <div className="space-y-3 p-4" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="esqueleto h-8 rounded-md" />
      ))}
    </div>
  );
}
