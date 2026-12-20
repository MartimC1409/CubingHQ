# Estado do projeto

> Atualizado a 20/12/2026. Lê isto primeiro se estás a continuar o trabalho noutra sessão.

## Onde estamos

| Fase | Estado |
|---|---|
| 0 — Descoberta | **Feita**, com a auditoria preparada mas por correr (faltam as chaves) |
| 1 — Fundações | **Feita** (ver abaixo o que ficou para fases seguintes) |
| 2 — Liga Portugal de ponta a ponta | **A começar.** A fatia funciona de ponta a ponta em modo demonstração; falta ligar dados reais (precisa de chaves, Supabase e Vercel) |
| 3 a 7 | Por fazer |

## Fase 1 — o que existe e foi testado

- **Base de dados** (`supabase/migrations/`): todas as tabelas da secção 8.4 e mais `job_locks`, `api_quota_counters` e `source_conflicts`. Datas em UTC, chaves únicas para ingestão idempotente, índices, versão do jogo por gatilho, pesquisa com `unaccent` + `pg_trgm`.
  - **RLS em todas as tabelas**; permissões começam fechadas. Leitura pública só dos dados desportivos e notícias; cada utilizador só vê e muda os seus dados; o papel nunca é alterado pelo próprio; tabelas de operação só para o servidor.
  - Regras de menores na própria base de dados: competições de formação recusam eventos, onzes e estatísticas de jogadores; fichas criadas pela comunidade não guardam data de nascimento, rating nem percentis.
  - A coluna `source` não aceita «demo»: os dados de demonstração não podem entrar na base de dados.
  - `npm run test:db`: cria um PostgreSQL descartável, aplica um «shim» do Supabase (que dá todas as permissões por omissão, como o Supabase) e as migrações, e corre **21 testes** (RLS, permissões, menores, idempotência, bloqueio de tarefas, quota diária, pesquisa «guimaraes»/«Benfca»).
- **Modo demonstração** (`src/demo/gerador.ts`): clubes, jogadores e competições inventados, só em memória, com jogos ao vivo simulados em relação à hora atual. Cobre os casos difíceis da secção 9: golo anulado pelo VAR, autogolo, penálti falhado, prolongamento e penáltis numa 2.ª mão com agregado, jogo atribuído na secretaria, adiado sem data, dedução de pontos, equipa B, nomes parecidos («Vitória Serra» e «Vitória Vale»), jogo às 23:30, distritais com os cinco estados de confiança, jogo distrital sem hora e sem marcadores. Níveis de cobertura A, B, C e D.
- **Repositório** (`src/data/`): interface única; memória (demo) e um repositório vazio para o modo real enquanto a leitura do Supabase não está ligada (mostra «Sem dados disponíveis», nunca inventa).
- **Interface** (Next.js 16, App Router, Cache Components):
  - Tokens de design claro e escuro desenhados em separado (`src/app/globals.css`); destaque ocre; magenta só para «ao vivo»; escala de ratings de 5 níveis num só tom, validada para daltonismo e contraste; tipografia do sistema com números tabulares.
  - Barra de navegação inferior (telemóvel), barra lateral com competições (computador), pesquisa no topo, faixa permanente «Dados de demonstração».
  - **Jogos**: faixa de datas com «Hoje» e calendário, filtros (Todos, Ao vivo com contagem, Terminados, Próximos, Favoritos) e âmbito (Portugal, Distritais, Internacional), grupos por competição que se fecham, estrela de favorito, cartões vermelhos, intervalo, penáltis, agregado, estado de confiança. Atualização a cada 30 s só com jogos ao vivo e separador visível, versões fora de ordem ignoradas, golo destacado e anunciado uma vez a leitores de ecrã, «Atualizado há X min» se os dados ao vivo tiverem mais de 3 min. Modo «Sem spoilers».
  - **Jogo** (`/jogo/[slug]`): cabeçalho, contagem decrescente, separadores só com dados (Resumo com resumo factual e relato, Estatísticas por período e grupos, Onzes provável/confirmado, Jogadores ordenável com coluna fixa, Remates com xG, Confronto direto, Classificação ao vivo provisória), origem e hora dos dados, nível de cobertura.
  - **Competição**, **Equipa** (com «Seguir»), **Competições**, **Favoritos** (sem conta), **Perfil** (tema, fuso Lisboa/Açores, sem spoilers), **Pesquisa** tolerante a gralhas, **Notícias** (estado vazio honesto: nenhuma fonte ativa).
  - Manifesto PWA e ícone; `noindex` em todo o modo demonstração.
- **Testes**: 113 unitários, 21 de base de dados, 24 de ponta a ponta (Playwright, telemóvel e computador) com verificação automática de acessibilidade (axe, WCAG 2.2 AA, falha em problemas sérios ou críticos) nos dois temas.
- **Integração contínua**: `.github/workflows/futebol-ci.yml` (tipos, lint, unitários, base de dados, build, ponta a ponta) e `futebol-auditoria.yml` (auditoria de cobertura manual, com segredos do GitHub; publica só o relatório, nunca as respostas brutas).

## Fase 1 — o que ficou para depois (e porquê)

- **Service worker / modo offline**: a app é instalável (manifesto), mas ainda não guarda os últimos dados para abrir sem rede. Fica para a Fase 7, com testes.
- **Painel de detalhe à direita no computador**: hoje o jogo abre numa página. Fase 7.
- **Ícones PNG** para instalação em todos os browsers (hoje só SVG). Fase 7.
- **CSP com nonces**. Fase 7 (há cabeçalhos de segurança básicos).
- **Página «Como calculamos»**, comparador, percentis e rating próprio: Fase 3.
- **Contas, sincronização de favoritos, exportar e apagar conta, notificações**: Fase 5.
- **Envio de resultados, moderação e backoffice**: Fase 6. As tabelas e as regras RLS já existem.
- **Política de privacidade e termos**: precisam de revisão jurídica (ver `docs/LEGAL.md`) antes de publicar.

## Fase 2 — o que falta (e o que depende de ti)

1. **Chaves**: `FOOTBALL_DATA_API_KEY` e `HIGHLIGHTLY_API_KEY` em `.env.local` (ver `README.md`). Depois, `npm run auditar` num computador com internet (ou o workflow «Relvado — auditoria de cobertura» no GitHub, com as chaves nos segredos do repositório).
2. **Projeto Supabase** (plano gratuito): aplicar `supabase/migrations/` e pôr `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY` em `.env.local`.
3. Do meu lado: o worker de ingestão (fornecedor → validação → normalização → Postgres, idempotente), a leitura do Supabase no repositório, o agendamento com `pg_cron`, e a comparação de 10 jogos reais com uma segunda fonte.
4. **Publicação**: pergunto-te antes de publicar ao público pela primeira vez.

## Limitações desta sessão (para quem continua)

- A rede bloqueia os sites dos fornecedores, dos jornais, do Supabase e da Vercel. A documentação foi lida por índice de pesquisa: confirmar sempre.
- Não há Docker: os testes de base de dados usam o PostgreSQL 16 local (`/usr/lib/postgresql/16/bin`); como a sessão corre como root, o script usa o utilizador `postgres`.

## Comandos

```bash
npm install
npm run dev           # http://localhost:3000 (modo demonstração sem .env.local)
npm run verificar     # tipos + lint + testes unitários
npm run test:db       # migrações, RLS e regras num PostgreSQL descartável
npm run build && npm run e2e   # testes de ponta a ponta com axe
npm run auditar       # auditoria de cobertura (precisa das chaves)
npm run custos        # regenera docs/CUSTOS.md
npm run verificar-feeds
```
