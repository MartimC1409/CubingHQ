"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent } from "react";
import { addRecentSearch, groupHits, type HitType } from "@/lib/pesquisa";
import { useRecentSearches } from "@/lib/preferencias";

interface Hit {
  type: HitType;
  slug: string;
  name: string;
  detail: string;
  href: string;
}

interface Option {
  key: string;
  href: string;
  name: string;
  detail: string | null;
  /** Texto a guardar nas pesquisas recentes quando se escolhe esta opção. */
  remember: string;
}

const PER_GROUP = 5;
const DEBOUNCE_MS = 120;

const searchHref = (q: string) => `/pesquisa?q=${encodeURIComponent(q)}`;

/**
 * Caixa de pesquisa do topo: resultados enquanto se escreve, agrupados por equipas, jogadores e
 * competições, e pesquisas recentes guardadas neste dispositivo. Sem JavaScript, é um formulário
 * normal que abre /pesquisa. Segue o padrão «combobox» com lista (setas, Enter, Escape).
 */
export function PesquisaInstantanea() {
  const router = useRouter();
  const id = useId();
  const listId = `${id}-lista`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  // Respostas já recebidas nesta visita, por texto pesquisado: voltar atrás não repete o pedido.
  const [found, setFound] = useState<Record<string, Hit[]>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useRecentSearches();

  const q = query.trim();
  const key = q.toLowerCase();
  const searching = q.length >= 2;
  const hits = searching ? (found[key] ?? null) : null;
  const known = hits !== null;

  useEffect(() => {
    if (!searching || known) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/pesquisa?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { hits: Hit[] };
        setFound((all) => ({ ...all, [key]: body.hits }));
        setFailed(null);
      } catch (error) {
        if ((error as Error).name !== "AbortError") setFailed(key);
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, known, q, searching]);

  const sections = hits
    ? groupHits(hits, PER_GROUP).map((g) => ({
        label: g.label,
        options: g.hits.map((h): Option => ({ key: `${h.type}-${h.slug}`, href: h.href, name: h.name, detail: h.detail || null, remember: q })),
      }))
    : !searching && recent.length > 0
      ? [{ label: "Pesquisas recentes", options: recent.map((r): Option => ({ key: `recente-${r}`, href: searchHref(r), name: r, detail: null, remember: r })) }]
      : [];
  // Cada opção leva o seu índice na lista completa (para as setas e o aria-activedescendant).
  const groups = sections.map((g, gi) => {
    const start = sections.slice(0, gi).reduce((n, prev) => n + prev.options.length, 0);
    return { ...g, options: g.options.map((o, oi) => ({ ...o, index: start + oi })) };
  });
  const options: Option[] = [...sections.flatMap((g) => g.options), ...(hits && hits.length > 0 ? [{ key: "todos", href: searchHref(q), name: `Ver todos os resultados para «${q}»`, detail: null, remember: q }] : [])];
  const showList = open && options.length > 0;
  const status = !searching ? "" : failed === key ? "A pesquisa falhou. Tenta outra vez." : hits === null ? "A pesquisar…" : hits.length === 0 ? `Nada encontrado para «${q}».` : `${hits.length} ${hits.length === 1 ? "resultado" : "resultados"}.`;
  const optionId = (i: number) => `${id}-opcao-${i}`;

  const choose = (option: Option) => {
    setRecent(addRecentSearch(recent, option.remember));
    setOpen(false);
    setActive(-1);
    setQuery("");
    inputRef.current?.blur();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const option = options[active];
    if (showList && option) {
      choose(option);
      router.push(option.href);
      return;
    }
    if (q.length < 2) return;
    setRecent(addRecentSearch(recent, q));
    setOpen(false);
    router.push(searchHref(q));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      if (options.length === 0) return;
      // -1 é o próprio campo: as setas percorrem as opções e voltam ao campo.
      const step = event.key === "ArrowDown" ? 1 : -1;
      const states = options.length + 1;
      setActive((current) => ((current + 1 + step + states) % states) - 1);
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setActive(-1);
      } else if (query) {
        setQuery("");
      }
    }
  };

  // Fecha quando o foco sai da caixa (Tab, clique fora).
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <form action="/pesquisa" role="search" className="ml-auto flex w-full max-w-md items-center" onSubmit={onSubmit}>
      <div className="relative w-full" onBlur={onBlur}>
        <label htmlFor={`${id}-campo`} className="sr-only">
          Pesquisar equipas, jogadores e competições
        </label>
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto-2" />
        <input
          ref={inputRef}
          id={`${id}-campo`}
          name="q"
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 && active < options.length ? optionId(active) : undefined}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={80}
          placeholder="Pesquisar"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-10 w-full rounded-full border border-linha bg-superficie-2 pl-9 pr-3 text-sm placeholder:text-texto-2"
        />
        <p role="status" className="sr-only">
          {open ? status : ""}
        </p>
        <div
          hidden={!showList}
          className="fixed inset-x-0 top-14 z-40 max-h-[70dvh] overflow-y-auto border-b border-linha bg-superficie shadow-lg sm:absolute sm:inset-x-auto sm:left-0 sm:right-0 sm:top-12 sm:rounded-lg sm:border"
        >
          <div id={listId} role="listbox" aria-label="Sugestões de pesquisa" className="py-1">
            {groups.map((g) => (
              <div key={g.label} role="group" aria-label={g.label}>
                <p aria-hidden="true" className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-texto-2">
                  {g.label}
                </p>
                {g.options.map((o) => {
                  const i = o.index;
                  return (
                    <Link
                      key={o.key}
                      id={optionId(i)}
                      href={o.href}
                      role="option"
                      aria-selected={i === active}
                      tabIndex={-1}
                      onClick={() => choose(o)}
                      onMouseMove={() => setActive(i)}
                      className={`flex min-h-11 flex-col justify-center px-3 py-1 text-sm ${i === active ? "bg-destaque-fundo" : ""}`}
                    >
                      <span className="truncate font-medium">{o.name}</span>
                      {o.detail ? <span className="truncate text-xs text-texto-2">{o.detail}</span> : null}
                    </Link>
                  );
                })}
              </div>
            ))}
            {hits && hits.length > 0 ? (
              <Link
                id={optionId(options.length - 1)}
                href={searchHref(q)}
                role="option"
                aria-selected={active === options.length - 1}
                tabIndex={-1}
                onClick={() => choose(options[options.length - 1]!)}
                onMouseMove={() => setActive(options.length - 1)}
                className={`flex min-h-11 items-center border-t border-linha px-3 text-sm text-destaque ${active === options.length - 1 ? "bg-destaque-fundo" : ""}`}
              >
                Ver todos os resultados para «{q}»
              </Link>
            ) : null}
          </div>
          {!searching && recent.length > 0 ? (
            <div className="border-t border-linha px-3 py-1 text-right">
              <button type="button" onClick={() => setRecent([])} className="min-h-9 text-xs text-texto-2 underline-offset-2 hover:underline">
                Limpar pesquisas recentes
              </button>
            </div>
          ) : null}
        </div>
        {open && searching && hits !== null && hits.length === 0 ? (
          <p className="fixed inset-x-0 top-14 z-40 border-b border-linha bg-superficie px-3 py-3 text-sm text-texto-2 shadow-lg sm:absolute sm:inset-x-auto sm:left-0 sm:right-0 sm:top-12 sm:rounded-lg sm:border">
            Nada encontrado para «{q}». Experimenta outra grafia ou só parte do nome.
          </p>
        ) : null}
      </div>
    </form>
  );
}
