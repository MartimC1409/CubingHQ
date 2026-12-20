# Relvado

Aplicação web instalável (PWA) de resultados, estatísticas e notícias de futebol, com o futebol português de cima a baixo: ligas profissionais, distritais e o melhor do futebol internacional. «Relvado» é um nome provisório (`src/config/app.ts`).

> Estado atual e próximos passos: [`docs/ESTADO.md`](docs/ESTADO.md). Publicar com dados reais: [`docs/PUBLICACAO.md`](docs/PUBLICACAO.md). O que é possível a custo zero: [`docs/RESUMO-FASE0.md`](docs/RESUMO-FASE0.md).

## Requisitos

- Node.js 22.12 ou mais recente e npm.
- Para `npm run test:db` e `npm run ensaio-real`: PostgreSQL 15 ou mais recente instalado localmente (com as extensões `pg_trgm` e `unaccent`, que vêm no pacote contrib). Os scripts criam e apagam uma base de dados descartável; não tocam em nenhuma base de dados real.

## Instalar

```bash
cd futebol
npm install
cp .env.example .env.local
npm run verificar
```

Sem Supabase, a app arranca em **modo de demonstração**, com clubes inventados e a faixa «Dados de demonstração». Com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (ou `DATABASE_URL`, em desenvolvimento), lê os dados reais que o worker gravou; se não houver dados, diz «Sem dados disponíveis».

## Chaves

Nunca escrevas chaves no código nem as coles em conversas: vão só para o `.env.local` (que o Git ignora) e para as definições do servidor.

| Variável | Onde se cria | Para quê |
|---|---|---|
| `FOOTBALL_DATA_API_KEY` | Site football-data.org → registo gratuito; a chave chega por email | Calendário, resultados e classificações (base) |
| `HIGHLIGHTLY_API_KEY` | Site highlightly.net → criar conta → plano Basic; a chave está no painel | Eventos, onzes e ao vivo (detalhe) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | supabase.com → novo projeto → Project Settings → API Keys | Leitura dos dados pela app (papel anon, regras RLS) |
| `SUPABASE_SECRET_KEY` | O mesmo sítio (chave «secret») | Só o worker no teu computador (`npm run ingerir`); nunca na Vercel |
| `INGESTAO_SEGREDO`, `REVALIDACAO_SEGREDO` | Gera com `openssl rand -hex 32` | Protegem a Edge Function de ingestão e `/api/revalidar` |
| `DATABASE_URL` | PostgreSQL local | Só desenvolvimento e testes |

Onde vai cada chave em produção (Supabase, Vercel): [`docs/PUBLICACAO.md`](docs/PUBLICACAO.md).

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | App em desenvolvimento em http://localhost:3000 |
| `npm run verificar` | Tipos, lint e testes unitários |
| `npm test` | Testes unitários |
| `npm run test:db` | Testes da base de dados e das regras RLS (PostgreSQL local) |
| `npm run e2e` | Testes de ponta a ponta em demonstração (Playwright, com axe); correr `npm run build` antes |
| `npm run ensaio-real` | Ensaio com dados reais sem rede: PostgreSQL descartável → worker com fornecedores simulados → app em modo real → Playwright |
| `npm run ingerir` | Uma execução do worker (`-- --ciclo` para uma por minuto); precisa de base de dados e chaves no `.env.local` |
| `npm run build:worker` | Empacota o worker para a Edge Function do Supabase |
| `npm run auditar` | Auditoria de cobertura dos fornecedores → `docs/COBERTURA.md` |
| `npm run custos` | Conta de pedidos por dia → `docs/CUSTOS.md` |
| `npm run verificar-feeds` | Verifica as fontes de notícias → `docs/FONTES-NOTICIAS.md` |

## Estrutura

```
src/app         páginas e rotas (Next.js App Router); /api/jogos e /api/revalidar
src/data        repositório: leitura da base de dados (funções api_*), demonstração, cache com etiquetas
src/domain      regras do futebol (resultado, classificação, estados, fusos, confiança)
src/providers   adaptadores dos fornecedores (football-data.org, Highlightly, demo)
src/ingestion   auditoria, orçamento de pedidos, planeamento e worker de ingestão
src/lib         utilitários (texto, feeds, revalidação)
supabase        migrações, Edge Function «ingestao», SQL de agendamento
docs            decisões, estado, publicação, cobertura, custos, legal, parcerias
scripts         auditoria, custos, feeds, worker, testes de base de dados, ensaio real
tests           unitários, base de dados, ponta a ponta (demo) e ensaio com dados reais
```

## Regras do projeto

- Nunca se inventam dados na app real; o modo demo é separado e está sempre identificado.
- Sem scraping: só APIs licenciadas, RSS públicos, contribuições e parcerias.
- As chaves ficam no servidor; o browser nunca fala com os fornecedores.
- Cada dado mostra a origem e a hora da última atualização.
- Sem odds, links de afiliados ou publicidade a apostas.
