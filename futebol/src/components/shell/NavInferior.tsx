"use client";

import { CalendarDays, Newspaper, Star, Trophy, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV_ITEMS = [
  { href: "/", label: "Jogos", icon: CalendarDays, match: (p: string) => p === "/" || p.startsWith("/jogo/") },
  { href: "/competicoes", label: "Competições", icon: Trophy, match: (p: string) => p.startsWith("/competic") },
  { href: "/noticias", label: "Notícias", icon: Newspaper, match: (p: string) => p.startsWith("/noticias") },
  { href: "/favoritos", label: "Favoritos", icon: Star, match: (p: string) => p.startsWith("/favoritos") },
  { href: "/perfil", label: "Perfil", icon: User, match: (p: string) => p.startsWith("/perfil") },
] as const;

/** Navegação inferior (telemóvel). No computador, a barra lateral tem as mesmas entradas. */
export function NavInferior() {
  const pathname = usePathname();
  return <NavInferiorBase pathname={pathname} />;
}

/** Versão sem item ativo, mostrada enquanto o endereço ainda não é conhecido (pré-renderização). */
export function NavInferiorBase({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {NAV_ITEMS.map(({ href, label, icon: Icon, match }) => {
          const active = pathname !== null && match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? "text-destaque" : "text-texto-2"}`}
              >
                <Icon size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function NavLateral() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navegação principal">
      <ul className="space-y-0.5">
        {NAV_ITEMS.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium ${active ? "bg-destaque-fundo text-destaque" : "text-texto hover:bg-superficie-2"}`}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
