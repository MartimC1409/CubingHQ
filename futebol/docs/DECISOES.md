# Registo de decisões

Decisões importantes e reversíveis tomadas sem perguntar (secção 14). Cada uma diz o porquê e como se desfaz.

## 2026-12-20

**D1 — O projeto vive em `futebol/` dentro do repositório CubingHQ.** É o único repositório disponível nesta sessão. A pasta é independente (package.json, lint, testes e deploy próprios) e está excluída do site CubingHQ (`.vercelignore` na raiz). Recomendação: mudar para um repositório próprio antes do lançamento — basta copiar a pasta, porque nada depende do resto.

**D2 — Versões.** Next.js 16.5 (App Router, Cache Components), React 19.3, TypeScript 6.0 (o 7 ainda não é suportado pelos plugins de lint), ESLint 9 (o 10 também não), Tailwind 4.3, Zod 4, Vitest 5, Playwright 1.63 (a mesma versão dos browsers já instalados), supabase-js 2. Sem alterações à stack pedida.

**D3 — Fornecedores.** football-data.org como base (calendário, resultados com atraso, classificações) e Highlightly como detalhe (eventos, onzes, ao vivo racionado). Cada adaptador valida tudo com Zod e converte para tipos próprios; os tipos do fornecedor não saem da pasta do adaptador. Campos que a documentação não deixou claros estão marcados «POR CONFIRMAR» e a auditoria verifica-os com respostas reais.

**D4 — Dados de demonstração só em memória.** O modo demo nunca escreve na base de dados; arranca com `DEMO_MODE=true` ou quando o Supabase não está configurado, e mostra sempre a faixa «Dados de demonstração». Clubes e jogadores demo são claramente inventados.

**D5 — Convenção do resultado.** `score` é o resultado do jogo **sem** o desempate por penáltis (que fica em `penalties`); autogolos contam para a equipa contrária; penáltis falhados e do desempate não somam. A football-data.org inclui os penáltis em `fullTime` (documentação), por isso o adaptador usa `regularTime + extraTime` nesses jogos.

**D6 — Nível de cobertura calculado, não declarado.** O nível A–D de cada competição e época vem da auditoria, com as regras de `src/ingestion/cobertura.ts`. Uma competição licenciada só com resultados (sem marcadores) usa o nível D («mínimo»): resultado, classificação e origem.

**D7 — Quota da Highlightly por prioridades.** Cada tipo de pedido só avança se sobrar um mínimo para os mais importantes (o ao vivo é o último a parar). O dia da quota conta-se em UTC até a auditoria confirmar quando o fornecedor reinicia o contador.

**D8 — Sem emblemas nem fotos dos fornecedores.** Escudo genérico com iniciais e cores próprias; silhueta para jogadores. Ativam-se emblemas só com direitos confirmados.

**D9 — Respostas em bruto fora do Git.** O repositório é público e os termos da Highlightly proíbem redistribuir dados: a auditoria guarda as respostas em `.auditoria/` (ignorada).

**D10 — Modelo de confiança: clube contra comunidade.** Além das regras da secção 3.4, se o resultado de um clube contradisser um consenso da comunidade (3 submissões iguais), o jogo passa a «Em disputa» e vai para moderação.

**D11 — «Hoje» inclui jogos que começaram ontem e ainda decorrem** (caso das 23h30). Os dias contam-se em Europe/Lisbon; os Açores são uma opção de fuso no perfil.

**D12 — «Ao vivo» só com dados frescos.** O selo «Ao vivo» aparece só em jogos acompanhados com dados ao vivo e atualizados há menos de 3 minutos; caso contrário mostra-se o minuto conhecido e «atualizado há X min» (secções 3.1 e 8.6).

**D13 — Notícias: feeds desligados até verificação.** A descoberta de feeds lê só as etiquetas `<link rel="alternate">` da página inicial de cada jornal (autodescoberta RSS), nunca o conteúdo. Cada fonte só se liga depois de o feed funcionar e de os termos serem lidos.

**D14 — Classificações calculadas por nós.** A partir dos resultados, com critérios de desempate configuráveis por competição (incluindo confronto direto reaplicado), deduções e pontos transportados. A tabela do fornecedor serve para validar. Casa e fora calculam-se sempre por nós.

**D15 — Worker no Supabase, não na Vercel.** `pg_cron` chama, via `pg_net`, uma Edge Function com o código de ingestão partilhado (TypeScript empacotado com esbuild). Os crons da Vercel Hobby só correm uma vez por dia e não servem para ao vivo.

**D16 — Nome provisório «Relvado»,** num só ficheiro (`src/config/app.ts`).

**D17 — Factos lidos por índice de pesquisa.** A rede desta sessão bloqueia os sites dos fornecedores; a documentação foi lida através de um índice de pesquisa e está datada. A auditoria é obrigatória antes de usar dados reais em produção.

**D18 — Nomes de competições sem patrocinadores.** «Liga Portugal», não o nome comercial (que inclui uma casa de apostas): coerente com a regra de não fazer publicidade a apostas.

**D19 — «Não encontrado» em streaming.** Com Cache Components, a resposta começa em 200 e a página «não encontrado» chega em streaming com `noindex` (documentação do Next.js). Para devolver 404 a sério teria de se validar o endereço no Proxy antes de renderizar; fica para a Fase 7, se fizer falta.

**D20 — Tipografia do sistema.** Sem descarregar fontes: carrega mais depressa (LCP) e todas as fontes de sistema têm números tabulares. Pode mudar-se num só sítio (`--font-sans`).

**D21 — Demonstração relativa à hora atual.** O conjunto demo refaz-se a cada 15 s, para o ao vivo avançar sem fornecedor. É determinístico para a mesma hora (testável).

**D22 — Cores dos dados.** Ratings: rampa de 5 passos de um só tom (azul), validada com o validador de paletas (monotonia, contraste e daltonismo), em claro e escuro, sempre com o número. Estatísticas: a equipa com o valor mais alto fica com a cor de dado e a outra a cinzento; a identidade vem da posição (casa à esquerda), não da cor. Remates: um campo por equipa, para não pôr duas cores a competir.

**D23 — Modo real sem dados inventados.** Enquanto a leitura do Supabase não está ligada, o modo real usa um repositório vazio: a interface diz «Sem dados disponíveis».

**D24 — Fuso horário em cookie.** O fuso escolhido no perfil vai num cookie para o servidor desenhar as horas certas (Lisboa ou Açores) sem piscar.

**D25 — Acessibilidade verificada automaticamente.** Os testes de ponta a ponta correm o axe (WCAG 2.2 AA) e falham em problemas sérios ou críticos. Não substitui testar com leitor de ecrã, que fica para a Fase 7.
