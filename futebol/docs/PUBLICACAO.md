# Publicar o Relvado com dados reais

> Guia passo a passo, a custo zero (planos gratuitos). **Nada disto foi feito ainda.** Publicar ao público pela primeira vez é decisão tua (secção 14 do enunciado): podes seguir os passos 1 a 6 sem tornar nada público e decidir só no passo 7.
>
> Regra de ouro: as chaves e os segredos só se escrevem no `.env.local`, no ficheiro `supabase/.env.funcoes` (os dois estão no `.gitignore`), no painel do Supabase e no painel da Vercel. Nunca no código, no Git ou numa conversa.

## Como as peças se ligam

```
pg_cron (a cada minuto, no Supabase)
  └─ pg_net → Edge Function «ingestao» (cabeçalho x-ingestao-segredo)
        ├─ football-data.org e Highlightly (só o servidor fala com eles)
        ├─ grava na base de dados (funções SQL, chave secreta do projeto)
        └─ avisa a app: POST /api/revalidar (cabeçalho x-revalidacao-segredo)
App Next.js na Vercel
  └─ lê só pelas funções api_* da base de dados, com a chave «publishable» (papel anon, regras RLS)
```

O número de pedidos aos fornecedores depende do calendário, nunca do número de visitantes: os visitantes só leem a base de dados (e a cache das páginas).

## 0. O que precisas

- Contas gratuitas: football-data.org, Highlightly, Supabase e Vercel (a Vercel liga-se ao teu GitHub).
- No teu computador: Node.js 22, `npm install` feito na pasta `futebol`, e `openssl` (vem no macOS e no Linux; no Windows usa o Git Bash).
- A CLI do Supabase corre com `npx supabase …` (não precisas de a instalar nem de Docker).

## 1. Chaves dos fornecedores

| Variável | Onde se cria |
|---|---|
| `FOOTBALL_DATA_API_KEY` | Site football-data.org → registo gratuito. A chave chega por email. |
| `HIGHLIGHTLY_API_KEY` | Site highlightly.net → criar conta → plano **Basic** (gratuito). A chave está no painel da conta. Uma só conta (regra do projeto). |

Põe as duas no `futebol/.env.local` (copia de `.env.example` se ainda não existir).

## 2. Auditoria de cobertura (antes de ligar dados reais)

```bash
npm run auditar
```

Gera `docs/COBERTURA.md`: que competições cada fornecedor tem de verdade, com que detalhe, e os limites lidos nos cabeçalhos das respostas. Lê o relatório antes de continuar; se alguma coisa contrariar `docs/DECISOES.md`, diz-me. Alternativa sem computador: o workflow «Relvado — auditoria de cobertura» no GitHub, com as duas chaves nos segredos do repositório (Settings → Secrets and variables → Actions).

## 3. Projeto Supabase e base de dados

1. supabase.com/dashboard → **New project** → plano Free, região **eu-west-3 (Paris)**, a mais próxima de Portugal. Guarda a palavra-passe da base de dados num gestor de palavras-passe.
   - O plano gratuito permite **2 projetos ativos por pessoa**, somando todas as organizações em que és dono ou administrador. Se já tiveres dois, o Supabase recusa o terceiro até pausares ou apagares um (decisão tua) ou mudares de plano (custa dinheiro).
2. Anota o **Project ID** («ref»): Project Settings → General.
3. Em Project Settings → API Keys copia a chave **publishable** (`sb_publishable_…`) e a **secret** (`sb_secret_…`). O URL do projeto é `https://<ref>.supabase.co`.
4. No `futebol/.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` a chave publishable
   - `SUPABASE_SECRET_KEY=` a chave secret (só para `npm run ingerir` no teu computador; nunca vai para a Vercel)
5. Aplica as migrações (tabelas, regras RLS, funções de ingestão e de leitura):

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <ref>
```

```bash
npx supabase db push
```

O `db push` aplica só `supabase/migrations/`. O «shim» dos testes (`tests/db/`) não vai para o projeto.

6. Verifica no painel: Database → Advisors (Security e Performance) não deve mostrar tabelas sem RLS.

## 4. Edge Function «ingestao» (o worker)

1. Gera os dois segredos próprios (um de cada vez; guarda-os no gestor de palavras-passe):

```bash
openssl rand -hex 32
```

2. Cria `futebol/supabase/.env.funcoes` (ignorado pelo Git) com estas cinco linhas e preenche-as no teu editor, a seguir ao `=`: os dois segredos que acabaste de gerar e as duas chaves do passo 1. `SITE_URL` fica vazio até ao passo 6.

```
INGESTAO_SEGREDO=
REVALIDACAO_SEGREDO=
FOOTBALL_DATA_API_KEY=
HIGHLIGHTLY_API_KEY=
SITE_URL=
```

`SUPABASE_URL` e `SUPABASE_SECRET_KEYS` são dados pela plataforma: não os ponhas aqui.

3. Envia os segredos e publica a função:

```bash
npx supabase secrets set --env-file supabase/.env.funcoes
```

```bash
npm run build:worker
```

```bash
npx supabase functions deploy ingestao
```

O `build:worker` empacota `src/ingestion` em `supabase/functions/ingestao/worker.bundle.js` (não vai para o Git; corre-o antes de cada deploy). O `supabase/config.toml` desliga a verificação de JWT nesta função: quem a protege é o cabeçalho `x-ingestao-segredo`. Sem Docker, a CLI publica pela API (para o forçar: `--use-api`).

4. Experimenta uma execução à mão, à espera do relatório (substitui os dois valores):

```bash
curl -s -X POST "https://<ref>.supabase.co/functions/v1/ingestao" -H "Content-Type: application/json" -H "x-ingestao-segredo: <INGESTAO_SEGREDO>" -d '{"esperar":true}'
```

As primeiras execuções criam o catálogo de competições e ligam-nas aos fornecedores (só com IDs obtidos dos próprios fornecedores). Sem o cabeçalho, a resposta tem de ser 401.

## 5. Agendamento (pg_cron a cada minuto)

1. No SQL Editor do Supabase, guarda dois segredos no Vault (escreve os valores só aí):

```sql
select vault.create_secret('https://<ref>.supabase.co', 'relvado_url_projeto');
select vault.create_secret('<INGESTAO_SEGREDO>', 'relvado_segredo_ingestao');
```

2. Cola e corre `supabase/sql/agendamento.sql` no SQL Editor. Cria duas tarefas: `relvado-ingestao` (cada minuto) e `relvado-limpar-cron` (limpeza diária do histórico do pg_cron).
3. Passados uns minutos, as consultas de verificação no fim desse ficheiro devem mostrar respostas 202 em `net._http_response` e linhas `ok` em `public.sync_jobs`.

Parar o worker a qualquer momento: `select cron.unschedule('relvado-ingestao');`.

## 6. Vercel (a app)

1. vercel.com → Add New → Project → importa o repositório do GitHub.
2. **Root Directory: `futebol`**. O framework (Next.js) é detetado sozinho. O deploy que a Vercel faz logo na importação usa o ramo `main`, que ainda não tem a pasta `futebol`: vai falhar, e é esperado (não publica nada).
3. Environment Variables (Production e Preview):

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | a chave publishable |
| `REVALIDACAO_SEGREDO` | o **mesmo** valor dado à Edge Function |
| `NEXT_PUBLIC_SITE_URL` | o endereço da app, por exemplo `https://<projeto>.vercel.app` |

Não ponhas na Vercel a chave secret do Supabase, as chaves dos fornecedores, `INGESTAO_SEGREDO` nem `DATABASE_URL`: a app não precisa delas. Não definas `DEMO_MODE` (ou deixa `false`).

4. Depois do primeiro deploy, diz à função onde está a app (não é preciso publicar a função outra vez):

```bash
npx supabase secrets set SITE_URL=https://<projeto>.vercel.app
```

5. **Antes do primeiro push**, em Settings → Git → Ignored Build Step, escolhe «Custom» e usa este comando, que cancela os builds de produção e deixa as pré-visualizações:

```bash
if [ "$VERCEL_ENV" = "production" ]; then exit 0; fi; exit 1
```

   Assim nada vai para produção por engano (o ramo `main` ainda nem tem a pasta `futebol`, e os builds dele falhariam). Quando decidires publicar, troca-o por `git diff HEAD^ HEAD --quiet -- .`, que só reconstrói a app quando a pasta `futebol` muda.
6. Em Settings → Functions, região **cdg1 (Paris)**, a mesma da base de dados (cada página faz pedidos à base de dados; longe dela, fica mais lenta).
7. Em Settings → Deployment Protection, confirma que a Vercel Authentication está ligada: as pré-visualizações ficam visíveis só para quem tem sessão na tua conta Vercel.

**Ponto a verificar no primeiro deploy.** O `.vercelignore` da raiz do repositório exclui `futebol/` do site CubingHQ. A documentação da Vercel diz que o ficheiro fica «na raiz do projeto», o que, com Root Directory `futebol`, deve querer dizer que não se aplica à app. Se o primeiro build falhar por não encontrar a app (por exemplo «No Next.js version detected»), é isto: diz-me antes de mexer no `.vercelignore`, porque ele protege o site CubingHQ.

**Ramo.** A Vercel publica em produção o ramo principal. O trabalho está no ramo `claude/great-albattani-lvpjuz`: podes ver uma pré-visualização desse ramo antes de juntar ao principal. Juntar é decisão tua.

## 7. Verificar antes de abrir ao público

Abre o endereço da pré-visualização e confirma, com dados reais:

- [ ] Não aparece a faixa «Dados de demonstração» e não há nenhum dado inventado.
- [ ] A lista de hoje mostra os jogos; «Atualizado às…» bate com a hora em `public.sync_jobs`.
- [ ] Num jogo ao vivo da Liga Portugal: o golo aparece em ≤ 90 s (secção 13), sem recarregar a página.
- [ ] 10 jogos comparados com uma segunda fonte (resultado, marcadores, minutos, cartões): anota-os em `docs/ESTADO.md`.
- [ ] Classificação igual à oficial em pelo menos 2 competições.
- [ ] Os jogos, as competições e as equipas abrem pelo endereço direto.
- [ ] Lighthouse (telemóvel) ≥ 90 em desempenho e ≥ 95 em acessibilidade.
- [ ] Na consola do browser: zero erros. No código-fonte da página: nenhuma chave além da publishable.
- [ ] `docs/LEGAL.md`: atribuições dos fornecedores visíveis, política de privacidade e termos revistos.

Atenção: em modo real a app deixa-se indexar pelos motores de busca (só o modo demonstração tem `noindex`). O endereço de produção é público a partir do primeiro deploy de produção; o domínio próprio fica para a Fase 7.

## Limites e riscos do plano gratuito

- **Supabase Free: no máximo 2 projetos ativos por pessoa.** Ver o passo 3.
- **Supabase Free pausa projetos com pouca atividade numa semana** e avisa por email uma semana antes. O worker faz pedidos à base de dados a cada minuto, o que deve chegar; se receberes o aviso, diz-me. Um projeto pausado restaura-se no painel até 90 dias depois.
- **Edge Functions**: o plano gratuito tem 500 000 invocações por mês; o worker usa cerca de 44 600 (ver `docs/CUSTOS.md`).
- **Vercel Hobby** é só para uso não comercial. Com publicidade ou receitas, o plano tem de mudar (decisão tua, com custos).
- **football-data.org** no plano gratuito dá resultados com atraso: a app mostra a hora da última atualização e nunca chama «ao vivo» a um resultado atrasado.
- **Highlightly Basic**: 100 pedidos por dia, gastos primeiro na Liga Portugal. Fora disso, as competições ficam no nível C (resultado, marcadores, cartões, classificação).

## Alternativa: worker no teu computador (sem Edge Function)

Para experimentar antes de agendar no Supabase, com as chaves no `.env.local`:

```bash
npm run ingerir
```

Ou continuamente, uma execução por minuto (Ctrl+C para parar):

```bash
npm run ingerir -- --ciclo
```

Se `NEXT_PUBLIC_SITE_URL` e `REVALIDACAO_SEGREDO` estiverem no `.env.local`, avisa também a app para atualizar as páginas.

## Desligar tudo

- Worker: `select cron.unschedule('relvado-ingestao');` no SQL Editor.
- App: Vercel → Settings → pausar o projeto, ou remover o domínio.
- Voltar a demonstração: `DEMO_MODE=true` na Vercel (a faixa «Dados de demonstração» aparece e nada real se mistura).
