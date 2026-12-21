# Estado do projeto

> Atualizado a 21/12/2026. Lê isto primeiro se estás a continuar o trabalho noutra sessão.

## Onde estamos

| Fase | Estado |
|---|---|
| 0 — Descoberta | **Feita**, com a auditoria preparada mas por correr (faltam as chaves) |
| 1 — Fundações | **Feita** (ver abaixo o que ficou para fases seguintes) |
| 2 — Liga Portugal de ponta a ponta | **Feita no código e testada sem rede.** Falta ligar às chaves reais, publicar e fazer as verificações da secção 13 com dados reais: depende de ti (ver «O que depende de ti») |
| 3 — Profundidade | **Feita em demonstração e no caminho real, testada sem rede.** Avancei com a tua autorização a 21/12/2026, antes de a Fase 2 estar verificada com dados reais. Em modo real, estatísticas de jogadores e de equipa por jogo só aparecem quando os adaptadores as lerem (falta confirmar o formato com respostas reais) |
| 4 — Amplitude | **Feita em demonstração e no caminho real, testada sem rede** (autorizada a 21/12/2026): formatos complexos, página da competição completa, pesquisa instantânea e ordem das competições. Em modo real, zonas, melhores ratings e onze dependem de dados que as fontes ativas ainda não dão (ver «o que falta») |
| 5 a 7 | Por fazer |

## Fase 1 — o que existe e foi testado

- **Base de dados** (`supabase/migrations/`): todas as tabelas da secção 8.4 e mais `job_locks`, `api_quota_counters` e `source_conflicts`. Datas em UTC, chaves únicas para ingestão idempotente, índices, versão do jogo por gatilho, pesquisa com `unaccent` + `pg_trgm`.
  - **RLS em todas as tabelas**; permissões começam fechadas. Leitura pública só dos dados desportivos e notícias; cada utilizador só vê e muda os seus dados; o papel nunca é alterado pelo próprio; tabelas de operação só para o servidor.
  - Regras de menores na própria base de dados: competições de formação recusam eventos, onzes e estatísticas de jogadores; fichas criadas pela comunidade não guardam data de nascimento, rating nem percentis.
  - A coluna `source` não aceita «demo»: os dados de demonstração não podem entrar na base de dados.
  - `npm run test:db`: cria um PostgreSQL descartável, aplica um «shim» do Supabase (que dá todas as permissões por omissão, como o Supabase) e as migrações, e corre **21 testes** (RLS, permissões, menores, idempotência, bloqueio de tarefas, quota diária, pesquisa «guimaraes»/«Benfca»).
- **Modo demonstração** (`src/demo/gerador.ts`): clubes, jogadores e competições inventados, só em memória, com jogos ao vivo simulados em relação à hora atual. Cobre os casos difíceis da secção 9: golo anulado pelo VAR, autogolo, penálti falhado, prolongamento e penáltis numa 2.ª mão com agregado, jogo atribuído na secretaria, adiado sem data, dedução de pontos, equipa B, nomes parecidos («Vitória Serra» e «Vitória Vale»), jogo às 23:30, distritais com os cinco estados de confiança, jogo distrital sem hora e sem marcadores. Níveis de cobertura A, B, C e D.
- **Repositório** (`src/data/`): interface única para a interface; memória (demonstração) e, desde a Fase 2, base de dados.
- **Interface** (Next.js 16, App Router, Cache Components):
  - Tokens de design claro e escuro desenhados em separado (`src/app/globals.css`); destaque ocre; magenta só para «ao vivo»; escala de ratings de 5 níveis num só tom, validada para daltonismo e contraste; tipografia do sistema com números tabulares.
  - Barra de navegação inferior (telemóvel), barra lateral com competições (computador), pesquisa no topo, faixa permanente «Dados de demonstração».
  - **Jogos**: faixa de datas com «Hoje» e calendário, filtros (Todos, Ao vivo com contagem, Terminados, Próximos, Favoritos) e âmbito (Portugal, Distritais, Internacional), grupos por competição que se fecham, estrela de favorito, cartões vermelhos, intervalo, penáltis, agregado, estado de confiança. Atualização a cada 30 s só com jogos ao vivo e separador visível, versões fora de ordem ignoradas, golo destacado e anunciado uma vez a leitores de ecrã, «Atualizado há X min» se os dados ao vivo tiverem mais de 3 min. Modo «Sem spoilers».
  - **Jogo** (`/jogo/[slug]`): cabeçalho, contagem decrescente, separadores só com dados (Resumo com resumo factual e relato, Estatísticas por período e grupos, Onzes provável/confirmado, Jogadores ordenável com coluna fixa, Remates com xG, Confronto direto, Classificação ao vivo provisória), origem e hora dos dados, nível de cobertura.
  - **Competição**, **Equipa** (com «Seguir»), **Competições**, **Favoritos** (sem conta), **Perfil** (tema, fuso Lisboa/Açores, sem spoilers), **Pesquisa** tolerante a gralhas, **Notícias** (estado vazio honesto: nenhuma fonte ativa).
  - Manifesto PWA e ícone; `noindex` em todo o modo demonstração.
- **Testes** da Fase 1: unitários, base de dados e ponta a ponta (Playwright, telemóvel e computador) com verificação automática de acessibilidade (axe, WCAG 2.2 AA, falha em problemas sérios ou críticos) nos dois temas. Totais atuais na secção da Fase 2.
- **Integração contínua**: `.github/workflows/futebol-ci.yml` (tipos, lint, unitários, base de dados, build, ponta a ponta) e `futebol-auditoria.yml` (auditoria de cobertura manual, com segredos do GitHub; publica só o relatório, nunca as respostas brutas).

## Fase 1 — o que ficou para depois (e porquê)

- **Service worker / modo offline**: a app é instalável (manifesto), mas ainda não guarda os últimos dados para abrir sem rede. Fica para a Fase 7, com testes.
- **Painel de detalhe à direita no computador**: hoje o jogo abre numa página. Fase 7.
- **Ícones PNG** para instalação em todos os browsers (hoje só SVG). Fase 7.
- **CSP com nonces**. Fase 7 (há cabeçalhos de segurança básicos).
- ~~Página «Como calculamos», comparador, percentis e rating próprio~~: feitos na Fase 3.
- **Contas, sincronização de favoritos, exportar e apagar conta, notificações**: Fase 5.
- **Envio de resultados, moderação e backoffice**: Fase 6. As tabelas e as regras RLS já existem.
- **Política de privacidade e termos**: precisam de revisão jurídica (ver `docs/LEGAL.md`) antes de publicar.

## Fase 2 — o que existe e foi testado

- **Ingestão** (`supabase/migrations/20261221000001_ingestao.sql`, `src/ingestion/`):
  - Funções SQL idempotentes para catálogo, ligação de fontes, equipas, jogos, eventos, onzes e classificações; só o worker (service_role) as executa. Repetir uma sincronização não cria duplicados (testado).
  - Uma fonte primária por competição (cria) e secundárias (completam). Resolução por grupo de campos, correções manuais que a sincronização não apaga, conflitos de resultado final registados (D26, D27).
  - Worker (`src/ingestion/worker.ts`): planeamento por minuto (função pura, testada), quota da Highlightly repartida pelos minutos de jogo (D29), respostas finais guardadas e nunca pedidas outra vez, registo de cada tarefa em `sync_jobs` e de cada pedido em `api_usage`, aviso à app no fim (`/api/revalidar`).
  - Edge Function `supabase/functions/ingestao` (Deno), com o worker empacotado por `npm run build:worker`; protegida por `x-ingestao-segredo`. Agendamento: `supabase/sql/agendamento.sql` (pg_cron + pg_net, segredos no Vault). Alternativa: `npm run ingerir -- --ciclo`.
  - Cobertura medida por competição e época, guardada na base de dados (D31).
- **Leitura** (`supabase/migrations/20261221000002_leitura.sql`, `src/data/`):
  - Funções `api_*` (security invoker, papel anon, RLS) para a lista do dia, jogo, competição, equipa, competições e pesquisa; a app valida tudo com Zod (`src/data/esquemas.ts`).
  - Cache em memória com etiquetas e prazos curtos (ao vivo 30 s); o worker invalida só as etiquetas que mudaram (D34).
  - «Atualizado às…» com a hora do dado mais antigo no ecrã e aviso se tiver mais de 3 minutos (D35).
  - Menores: sem eventos, onzes nem cartões por jogador nas competições de formação; jogadores ocultos aparecem como «Nome removido a pedido».
  - Classificação ao vivo: à tabela oficial somam-se só os jogos que começaram depois de ela ser lida, com aviso de que é provisória (D39).
- **Correções desta fase na interface**: nada transborda na horizontal a 360 px (havia texto para leitores de ecrã a sair da faixa de datas); nomes de países em português (D38); várias tabelas de classificação por fase ou grupo.
- **Testes** (todos a passar a 20/12/2026):
  - 156 unitários (`npm test`);
  - 54 de base de dados (`npm run test:db`): RLS, permissões, menores, ingestão idempotente, ligação de fontes, resolução, cobertura, worker com fornecedores simulados, leitura como visitante, classificação ao vivo sem contar jogos duas vezes;
  - 26 de ponta a ponta em demonstração (`npm run e2e`), com axe nos dois temas e verificação a 360 px;
  - 7 no ensaio com dados reais (`npm run ensaio-real`): PostgreSQL descartável → worker → app em modo real → Playwright (lista, jogo com classificação ao vivo provisória, competição, equipa, axe, golo final que aparece depois do aviso do worker, recusa de `/api/revalidar` sem segredo, 360 px). Corre também na integração contínua.
  - Capturas a 360 e 1280 px, claro e escuro, revistas à mão no ensaio real.

## Fase 2 — o que falta (dito com franqueza)

- **Nada foi ligado a fornecedores reais nem publicado.** A rede desta sessão bloqueia os fornecedores, o Supabase e a Vercel; tudo foi testado com respostas simuladas com a forma documentada das APIs. A auditoria (`npm run auditar`) tem de correr antes de confiar nos adaptadores.
- **Verificações da secção 13 que precisam de dados reais**: 10 jogos comparados com uma segunda fonte; classificação igual à oficial em 2 competições; golo em ≤ 90 s num jogo acompanhado ao vivo; Lighthouse em produção; zero erros na consola em produção. Lista em `docs/PUBLICACAO.md`, passo 7.
- **Classificação calculada por nós** a partir de todos os resultados, para comparar com a do fornecedor (D37). A classificação ao vivo já existe em modo real (D39).
- **Estatísticas de equipa, remates, jogadores e ratings** em modo real: os blocos escondem-se (não há dados inventados). O adaptador da Highlightly ainda não lê as estatísticas porque o formato não está confirmado: escreve-se a partir das respostas reais guardadas pela auditoria. A Fase 3 já grava e lê estas estatísticas (D53); falta só o adaptador.
- **Agregado das eliminatórias**: só aparece quando a ligação entre as duas mãos existir na base de dados; os fornecedores gratuitos não a dão diretamente.
- **A verificar na primeira publicação**: se o `.vercelignore` da raiz (que protege o site CubingHQ) afeta o projeto da app; se a invalidação da cache chega a todas as instâncias da Vercel (o prazo de 30 s limita o atraso); se a atividade do worker chega para o Supabase gratuito não pausar o projeto.

## Fase 3 — o que existe e foi testado

- **Domínio** (`src/domain/`, funções puras com testes):
  - Rating próprio versionado (`rating.ts`, pesos em `src/config/rating.ts`, v1): base 6,0, pesos por posição, «–» com menos de 15 minutos; nunca misturado com o da fonte (D40, D52).
  - Época agregada sem números inventados: total só se a fonte deu a estatística em todos os jogos; «por 90» a partir de 90 minutos (D41).
  - Características por percentis contra a mesma posição, competição e época, com 450 minutos e 20 jogadores no mínimo; eixos próprios para guarda-redes; pontos fortes e fracos com o número que os justifica e a nota da amostra (D42).
  - Estatísticas de equipa com posição na competição e golos por intervalo de 15 minutos (D46); posição por jornada recalculada com os resultados de cada altura.
  - Comparador: avisos de comparação pouco justa, percentis por posição para equipas, endereço partilhável (D47, D49).
- **Páginas**: jogador (`/jogador/[slug]`, D44), equipa com separadores (D45), comparador (`/comparar`, 2 a 4 jogadores ou 2 equipas, radar sobreposto até 3 com cores validadas para daltonismo, D48), «Como calculamos» gerada da configuração (D50). Ligações «Comparar» na equipa e no jogador; secção «Ferramentas» na barra lateral.
- **Modo real** (`supabase/migrations/20261223000001_profundidade.sql`, `src/data/epoca-real.ts`):
  - `ingest_match_stats` grava estatísticas de equipa e de jogadores por jogo (só números, rating da fonte identificado, substituição por inteiro, menores recusados) e o worker invalida as etiquetas do jogo e da época (D53).
  - `api_season_data` dá os ingredientes da época; a app calcula com o mesmo código da demonstração (D51). `api_match_players` e `api_player_page` completam a página do jogo e a do jogador; a pesquisa leva à página do jogador (D54).
  - Sem plantel registado, o Plantel mostra quem jogou; sem critérios de desempate guardados, a posição por jornada avisa que usa critérios gerais (D55).
- **Testes** (todos a passar a 21/12/2026):
  - 207 unitários (`npm test`), com rating, época, percentis, características, estatísticas de equipa, comparador e montagem da época a partir da base de dados;
  - 61 de base de dados (`npm run test:db`), 7 novos: gravação das estatísticas, página do jogo com ratings da fonte e o nosso, página do jogador, jogador que só aparece num onze, fichas escondidas e da comunidade, página da equipa, formato dos dados da época;
  - 48 de ponta a ponta em demonstração (telemóvel e computador), com axe nos dois temas e a 360 px (jogador, equipa, comparador, «Como calculamos»);
  - 7 no ensaio com dados reais (`npm run ensaio-real`, mais as capturas com `ENSAIO_CAPTURAS`), um deles novo (estatísticas da equipa só com o que foi gravado, comparador de equipas, jogador encontrado pela pesquisa sem números inventados, página não encontrada) e capturas revistas à mão a 360 e 1280 px, claro e escuro.

## Fase 3 — o que falta (dito com franqueza)

- **Ler as estatísticas nos adaptadores.** Sem chaves, o formato das estatísticas da Highlightly (equipa e jogadores) e o que a football-data.org dá no plano gratuito não estão confirmados (regra 7). Até lá, em modo real: a equipa mostra registo, médias de golos, posição na competição e golos por intervalo (dos resultados e eventos); posse, remates e afins não aparecem; os jogadores têm página com identidade, equipa, número e posição, mas sem estatísticas, rating nem características.
- **Quota da Highlightly**: o plano gratuito limita quantos jogos recebem detalhe por dia; os percentis precisam de 20 jogadores com 450 minutos na mesma posição. Em muitas competições as características vão ficar indisponíveis (a página explica porquê). Medir com a auditoria.
- **Planteis registados**: ainda não se ingere o plantel oficial de nenhuma fonte (a confirmar na auditoria se alguma o dá no plano gratuito). Até lá, o Plantel é de quem jogou.
- **Transferências, palmarés e notícias da equipa; lesões, seleção e títulos do jogador**: escondidos, porque nenhuma fonte ativa os dá.
- **Rating próprio afinado só com dados demo** (médias por posição entre 6,6 e 6,9). Rever os pesos com dados reais e, se mudarem, publicar a v2 (a página «Como calculamos» acompanha).

## Fase 4 — o que existe e foi testado

- **Formatos** (`src/domain/eliminatorias.ts`, `src/domain/standings.ts`, `src/domain/rankings.ts`): eliminatórias a uma e duas mãos (agregado, prolongamento, penáltis, secretaria, sem regra dos golos fora), árvore alinhada entre rondas, classificação casa/fora/forma, pontos transportados com a razão, marcadores, assistências, cartões, jogos sem sofrer, melhores ratings e onze da jornada (D57–D61).
- **Demonstração** com fase de liga única + play-off + quartos a duas mãos (um ao vivo), taça com prolongamento e penáltis, e campeonato com duas séries e fase de subida com pontos transportados (D62).
- **Página da competição** em separadores (D63): Classificação com quatro vistas e uma tabela por fase e série; Jogos por jornada com setas e endereço partilhável; Eliminatórias em árvore (desliza na horizontal no telemóvel); Estatísticas (rankings e as cinco melhores equipas em oito métricas); Onze da jornada com navegação entre jornadas fechadas. Competições de formação sem rankings de jogadores.
- **Modo real** (D64): classificação geral, casa e fora da fonte, forma calculada, fases com tipo confirmado pelos dados e ordem pelos jogos, arquivo de épocas (`?epoca=`), árvore das eliminatórias, rankings a partir dos eventos gravados e onze quando houver ratings. Formação e competições da comunidade sem rankings de jogadores (D61).
- **Pesquisa instantânea** (D65–D67): resultados enquanto se escreve, agrupados em equipas, jogadores e competições, tolerante a acentos e gralhas («estrla», «quintas»), com setas, Enter e Escape; pesquisas recentes guardadas só no dispositivo; a página `/pesquisa` agrupada e com totais. A rota `/api/pesquisa` devolve só o necessário e fica em cache no alojamento.
- **Ordem das competições** (D68): no perfil, subir e descer cada competição; a página inicial segue essa ordem depois dos favoritos; «Repor ordem por omissão».
- **Corrigido de passagem**: o interruptor «Sem spoilers» tinha a bolinha fora do sítio (encostada à direita quando desligado e fora do interruptor quando ligado); agora há um teste para isso.
- **Testes**: 234 unitários (formatos, jornadas, menores, demonstração, pesquisa agrupada, recentes e ordem), 65 de base de dados (4 novos: vistas, forma, rankings só com eventos completos, fichas da comunidade e escondidas, arquivo de épocas, eliminatória a duas mãos e tipo de fase pelos dados), 82 de ponta a ponta em demonstração (34 novos: os três formatos, vistas, árvore, rankings, onze, épocas, pesquisa instantânea com teclado, recentes, sem JavaScript, ordem das competições, axe em todos os separadores e com as sugestões abertas nos dois temas, 360 px sem transbordar) e 9 no ensaio real (2 novos: página da competição com o que o worker gravou e pesquisa instantânea na base de dados).

## Fase 4 — o que falta (dito com franqueza)

- **Zonas de subida, descida e qualificação em modo real**: nenhuma fonte ativa as dá de forma estruturada (a confirmar na auditoria); até lá, a tabela real não tem cores nem legenda de zonas, em vez de as inventar.
- **Melhores ratings e onze em modo real** dependem das estatísticas de jogadores, que os adaptadores ainda não leem (ver Fase 3).
- **Sem JavaScript**, a caixa do topo abre `/pesquisa`, mas (como em toda a app) os resultados chegam em streaming e só aparecem com JavaScript. Aceitável para uma PWA; a rever se houver pedidos.
- **Barra lateral do computador** não segue a ordem escolhida (é desenhada no servidor; a escolha está no dispositivo). Passa a seguir quando houver contas (Fase 5).
- **Competições sem fonte gratuita** (secção 4): continuam escondidas, prontas a ativar.

## O que depende de ti

1. **Chaves** dos fornecedores e **auditoria** (`docs/PUBLICACAO.md`, passos 1 e 2).
2. **Projeto Supabase** gratuito, migrações, Edge Function e agendamento (passos 3 a 5). A 21/12/2026 a tua conta já tinha os 2 projetos gratuitos ativos («max» e «sergio-carvalho-pt») e escolheste não pausar nenhum: o projeto do Relvado fica por criar até haver lugar.
3. **Projeto Vercel** com Root Directory `futebol` (passo 6). A ligação da Vercel ao Claude recusou criar projetos (403), por isso é pelo painel.
4. **Autorização para publicar ao público pela primeira vez** (secção 14). Os passos 1 a 6 podem fazer-se numa pré-visualização; produção só com o teu «sim».

## Limitações desta sessão (para quem continua)

- A rede bloqueia os sites dos fornecedores, dos jornais, do Supabase e da Vercel. A documentação foi lida por índice de pesquisa: confirmar sempre.
- Não há Docker: os testes de base de dados usam o PostgreSQL 16 local (`/usr/lib/postgresql/16/bin`); como a sessão corre como root, o script usa o utilizador `postgres`.

## Comandos

```bash
npm install
npm run dev           # http://localhost:3000 (modo demonstração sem .env.local)
npm run verificar     # tipos + lint + testes unitários
npm run test:db       # migrações, RLS e regras num PostgreSQL descartável
npm run build && npm run e2e   # testes de ponta a ponta com axe (demonstração)
npm run ensaio-real   # caminho completo com dados reais simulados, sem rede
npm run auditar       # auditoria de cobertura (precisa das chaves)
npm run ingerir       # uma execução do worker (-- --ciclo para uma por minuto)
npm run build:worker  # empacota o worker para a Edge Function
npm run custos        # regenera docs/CUSTOS.md
npm run verificar-feeds
```
