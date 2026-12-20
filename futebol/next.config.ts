import type { NextConfig } from "next";

/**
 * Cabeçalhos de segurança aplicados a todas as respostas.
 * A política de segurança de conteúdo (CSP) completa, com nonces, fica para a Fase 7
 * (ver docs/ESTADO.md); aqui fica já o essencial que não parte nada.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
];

const nextConfig: NextConfig = {
  // A app vive numa subpasta do repositório (futebol/): a raiz do projeto é esta pasta.
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  reactStrictMode: true,
  // Cada pasta de teste ou script fica fora do bundle; a app só lê src/.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
