# Relvado

Aplicação web instalável (PWA) de resultados, estatísticas e notícias de futebol, com o futebol português de cima a baixo: ligas profissionais, distritais e o melhor do futebol internacional. «Relvado» é um nome provisório (`src/config/app.ts`).

> Estado atual e próximos passos: [`docs/ESTADO.md`](docs/ESTADO.md). O que é possível a custo zero: [`docs/RESUMO-FASE0.md`](docs/RESUMO-FASE0.md).

## Requisitos

- Node.js 22.12 ou mais recente e npm.
- Para os testes de base de dados: PostgreSQL 16 instalado localmente (ou Docker).

Para `npm run test:db`: PostgreSQL 15 ou mais recente instalado localmente (com as extensões `pg_trgm` e `unaccent`, que vêm no pacote contrib). O script cria e apaga uma base de dados descartável; não toca em nenhuma base de dados real.

## Instalar

```bash
cd futebol
npm install
cp .env.example .env.local
npm run verificar
```

Sem chaves e sem Supabase, a app arranca em **modo de demonstração**, com clubes inventados e a faixa «Dados de demonstração».

## Chaves

Nunca escrevas chaves no código nem as coles em conversas: vão só para o `.env.local` (que o Git ignora) e para as definições do servidor.

| Variável | Onde se cria | Para quê |
|---|---|---|
| `FOOTBALL_DATA_API_KEY` | Site football-data.org → registo gratuito; a chave chega por email | Calendário, resultados e classificações (base) |
| `HIGHLIGHTLY_API_KEY` | Site highlightly.net → criar conta → plano Basic; a chave está no painel | Eventos, onzes e ao vivo (detalhe) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | supabase.com → novo projeto → Project Settings → API Keys | Base de dados, worker e tempo real (Fase 2) |
| `INGESTAO_SEGREDO`, `REVALIDACAO_SEGREDO` | Gera com `openssl rand -hex 32` | Protegem os endpoints internos |

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | App em desenvolvimento em http://localhost:3000 |
| `npm run verificar` | Tipos, lint e testes unitários |
| `npm test` | Testes unitários |
| `npm run test:db` | Testes da base de dados e das regras RLS (PostgreSQL local) |
| `npm run e2e` | Testes de ponta a ponta (Playwright, com axe); correr `npm run build` antes |
| `npm run auditar` | Auditoria de cobertura dos fornecedores → `docs/COBERTURA.md` |
| `npm run custos` | Conta de pedidos por dia → `docs/CUSTOS.md` |
| `npm run verificar-feeds` | Verifica as fontes de notícias → `docs/FONTES-NOTICIAS.md` |

## Estrutura

```
src/domain      regras do futebol (resultado, classificação, estados, fusos, confiança)
src/providers   adaptadores dos fornecedores (football-data.org, Highlightly, demo)
src/ingestion   auditoria, orçamento de pedidos e worker de ingestão
src/lib         utilitários (texto, leitura segura de feeds)
docs            decisões, estado, cobertura, custos, legal, parcerias
scripts         auditoria, custos, feeds
tests           testes unitários e de base de dados
```

## Regras do projeto

- Nunca se inventam dados na app real; o modo demo é separado e está sempre identificado.
- Sem scraping: só APIs licenciadas, RSS públicos, contribuições e parcerias.
- As chaves ficam no servidor; o browser nunca fala com os fornecedores.
- Cada dado mostra a origem e a hora da última atualização.
- Sem odds, links de afiliados ou publicidade a apostas.
