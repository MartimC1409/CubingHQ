import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { APP } from "@/config/app";
import { readServerEnv, resolveDataMode } from "@/config/env";
import { BarraLateral, BarraLateralEsqueleto } from "@/components/shell/BarraLateral";
import { NavInferior, NavInferiorBase } from "@/components/shell/NavInferior";
import { THEME_BOOTSTRAP } from "@/lib/tema";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

const demo = resolveDataMode(readServerEnv()).demo;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  // Dados de demonstração nunca devem aparecer em motores de pesquisa.
  robots: demo ? { index: false, follow: false } : undefined,
  title: { default: `${APP.name} — resultados de futebol`, template: `%s · ${APP.name}` },
  description: APP.description,
  applicationName: APP.name,
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false },
  openGraph: { siteName: APP.name, locale: "pt_PT", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f4f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1012" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

function Logotipo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight" aria-label={`${APP.name}, página inicial`}>
      <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="7" fill="var(--destaque)" />
        <path d="M16 6v20M6 16h4M22 16h4" stroke="var(--superficie)" strokeWidth="2" strokeLinecap="round" />
        <circle cx="16" cy="16" r="5" fill="none" stroke="var(--superficie)" strokeWidth="2" />
      </svg>
      <span className="text-[17px]">{APP.name}</span>
    </Link>
  );
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const mode = resolveDataMode(readServerEnv());
  return (
    <html lang="pt-PT" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body className="min-h-dvh bg-fundo text-texto antialiased">
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-superficie focus:px-3 focus:py-2">
          Saltar para o conteúdo
        </a>
        <header className="sticky top-0 z-30 border-b border-linha bg-superficie/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
            <Logotipo />
            <form action="/pesquisa" role="search" className="ml-auto flex w-full max-w-md items-center">
              <label htmlFor="pesquisa-topo" className="sr-only">
                Pesquisar equipas, jogadores e competições
              </label>
              <div className="relative w-full">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto-2" />
                <input
                  id="pesquisa-topo"
                  name="q"
                  type="search"
                  autoComplete="off"
                  placeholder="Pesquisar"
                  className="h-10 w-full rounded-full border border-linha bg-superficie-2 pl-9 pr-3 text-sm placeholder:text-texto-2"
                />
              </div>
            </form>
          </div>
        </header>
        {mode.demo ? (
          <div role="note" className="border-b border-linha bg-destaque-fundo text-destaque">
            <p className="mx-auto max-w-[1600px] px-4 py-1.5 text-center text-xs font-semibold">
              Dados de demonstração — clubes, jogadores e resultados inventados.
            </p>
          </div>
        ) : null}
        <div className="mx-auto flex max-w-[1600px]">
          <aside className="hidden w-64 shrink-0 border-r border-linha lg:block" aria-label="Competições">
            <Suspense fallback={<BarraLateralEsqueleto />}>
              <BarraLateral />
            </Suspense>
          </aside>
          <main id="conteudo" className="min-w-0 flex-1 pb-24 lg:pb-10">
            {children}
          </main>
        </div>
        <Suspense fallback={<NavInferiorBase pathname={null} />}>
          <NavInferior />
        </Suspense>
      </body>
    </html>
  );
}
