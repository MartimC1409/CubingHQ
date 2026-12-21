import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GuardarPesquisa, PesquisasRecentes } from "@/components/pesquisa/PesquisasRecentes";
import { getRepository } from "@/data";
import { groupHits, HITS_PER_TYPE } from "@/lib/pesquisa";

export const metadata: Metadata = { title: "Pesquisa", robots: { index: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function PesquisaPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <h1 className="text-xl font-semibold">Pesquisa</h1>
      <Suspense fallback={<div className="esqueleto h-40 rounded-lg" aria-busy="true" />}>
        <Resultados searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Resultados({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 80);
  const repo = await getRepository();
  const hits = q.length >= 2 ? await repo.search(q) : [];
  const groups = groupHits(hits);
  return (
    <>
      <form action="/pesquisa" role="search" className="flex gap-2">
        <label htmlFor="pesquisa-pagina" className="sr-only">
          Pesquisar
        </label>
        <input
          id="pesquisa-pagina"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={80}
          placeholder="Equipa, jogador ou competição"
          className="h-11 min-w-0 flex-1 rounded-lg border border-linha bg-superficie px-3"
        />
        <button type="submit" className="h-11 rounded-lg bg-destaque px-4 text-sm font-semibold text-superficie">
          Pesquisar
        </button>
      </form>
      {q.length < 2 ? (
        <>
          <p className="text-sm text-texto-2">Escreve pelo menos duas letras. Acentos e pequenas gralhas não fazem mal.</p>
          <PesquisasRecentes />
        </>
      ) : (
        <>
          <GuardarPesquisa q={q} />
          {groups.length === 0 ? (
            <p className="rounded-lg border border-dashed border-linha-forte p-4 text-sm text-texto-2">
              Nada encontrado para «{q}». Experimenta outra grafia ou só parte do nome.
            </p>
          ) : (
            <div className="space-y-5">
              {groups.map((g) => (
                <section key={g.type} aria-labelledby={`grupo-${g.type}`} className="space-y-2">
                  <h2 id={`grupo-${g.type}`} className="text-sm font-semibold">
                    {g.label} <span className="font-normal text-texto-2">· {g.total}</span>
                  </h2>
                  <ul className="divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-superficie">
                    {g.hits.map((h) => (
                      <li key={`${h.type}-${h.slug}`}>
                        <Link href={h.href} className="flex min-h-12 flex-col justify-center px-3 py-1 hover:bg-superficie-2">
                          <span className="block text-sm font-medium">{h.name}</span>
                          {h.detail ? <span className="block text-xs text-texto-2">{h.detail}</span> : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {g.total >= HITS_PER_TYPE ? (
                    <p className="text-xs text-texto-2">Mostramos os {HITS_PER_TYPE} mais parecidos. Escreve mais do nome para afinar.</p>
                  ) : null}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
