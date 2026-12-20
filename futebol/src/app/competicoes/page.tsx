import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { areaName } from "@/domain/area";
import { COVERAGE_LABEL } from "@/components/Origem";
import { getRepository } from "@/data";
import type { Competition } from "@/domain/types";

export const metadata: Metadata = { title: "Competições" };

const SCOPES: { scope: Competition["scope"]; title: string }[] = [
  { scope: "portugal", title: "Portugal" },
  { scope: "distrital", title: "Distritais" },
  { scope: "internacional", title: "Internacional" },
];

export default function CompeticoesPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <h1 className="text-xl font-semibold">Competições</h1>
      <Suspense fallback={<div className="esqueleto h-64 rounded-lg" aria-busy="true" />}>
        <Lista />
      </Suspense>
    </div>
  );
}

async function Lista() {
  const repo = await getRepository();
  const competitions = await repo.competitions();
  if (competitions.length === 0) {
    return <p className="rounded-lg border border-dashed border-linha-forte p-4 text-sm text-texto-2">Sem dados disponíveis. As competições aparecem quando a ligação aos dados reais estiver ativa.</p>;
  }
  return (
    <>
      {SCOPES.map(({ scope, title }) => {
        const list = competitions.filter((c) => c.scope === scope);
        if (list.length === 0) return null;
        return (
          <section key={scope} aria-labelledby={`ambito-${scope}`}>
            <h2 id={`ambito-${scope}`} className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-2">
              {title}
            </h2>
            <ul className="divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-superficie">
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={`/competicao/${c.slug}`} className="flex min-h-12 items-center justify-between gap-3 px-3 hover:bg-superficie-2">
                    <span>
                      <span className="block text-sm font-medium">{c.name}</span>
                      <span className="block text-xs text-texto-2">{areaName(c.area)}</span>
                    </span>
                    <span className="text-xs text-texto-2">{COVERAGE_LABEL[c.coverage]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
