# Registo de decisões

Decisões importantes e reversíveis tomadas sem perguntar (secção 14). Cada uma diz o porquê e como se desfaz.

## 2026-12-20

**D1 — O projeto vive em `futebol/` dentro do repositório CubingHQ.** É o único repositório disponível nesta sessão. A pasta é independente (package.json, lint, testes e deploy próprios) e está excluída do site CubingHQ (`.vercelignore` na raiz). Recomendação: mudar para um repositório próprio antes do lançamento — basta copiar a pasta, porque nada depende do resto.

**D2 — Versões.** Next.js 16.5 (App Router, Cache Components), React 19.3, TypeScript 6.0 (o 7 ainda não é suportado pelos plugins de lint), ESLint 9 (o 10 também não), Tailwind 4.3, Zod 4, Vitest 5, Playwright 1.63 (a mesma versão dos browsers já instalados), supabase-js 2. Sem alterações à stack pedida.

**D3 — Fornecedores.** football-data.org como base (calendário, resultados com atraso, classificações) e Highlightly como detalhe (eventos, onzes, ao vivo racionado). Cada adaptador valida tudo com Zod e converte para tipos próprios; os tipos do fornecedor não saem da pasta do adaptador. Campos que a documentação não deixou claros estão marcados «POR CONFIRMAR» e a auditoria verifica-os com respostas reais.

**D4 — Dados de demonstração só em memória.** O modo demo nunca escreve na base de dados; arranca com `DEMO_MODE=true` ou quando o Supabase não está configurado, e mostra sempre a faixa «Dados de demonstração». Clubes e jogadores demo são claramente inventados.

**D5 — Convenção do resultado.** `score` é o resultado do jogo **sem** o desempate por penáltis (que fica em `penalties`); autogolos contam para a equipa contrária; penáltis falhados e do desempate não somam. A football-data.org inclui os penáltis em `fullTime` (documentação), por isso o adaptador usa `regularTime + extraTime` nesses jogos.

**D6 — Nível de cobertura calculado, não declarado.** O nível A–D de cada competição e época vem da auditoria, com as regras de `src/ingestion/cobertura.ts`. Uma competição licenciada só com resultados (sem marcadores) usa o nível D («mínimo»): resultado, classificação e origem. *Revista em D31: com fornecedor licenciado, o mínimo é C; D fica para a comunidade.*

**D7 — Quota da Highlightly por prioridades.** Cada tipo de pedido só avança se sobrar um mínimo para os mais importantes (o ao vivo é o último a parar). O dia da quota conta-se em UTC até a auditoria confirmar quando o fornecedor reinicia o contador.

**D8 — Sem emblemas nem fotos dos fornecedores.** Escudo genérico com iniciais e cores próprias; silhueta para jogadores. Ativam-se emblemas só com direitos confirmados.

**D9 — Respostas em bruto fora do Git.** O repositório é público e os termos da Highlightly proíbem redistribuir dados: a auditoria guarda as respostas em `.auditoria/` (ignorada).

**D10 — Modelo de confiança: clube contra comunidade.** Além das regras da secção 3.4, se o resultado de um clube contradisser um consenso da comunidade (3 submissões iguais), o jogo passa a «Em disputa» e vai para moderação.

**D11 — «Hoje» inclui jogos que começaram ontem e ainda decorrem** (caso das 23h30). Os dias contam-se em Europe/Lisbon; os Açores são uma opção de fuso no perfil.

**D12 — «Ao vivo» só com dados frescos.** O selo «Ao vivo» aparece só em jogos acompanhados com dados ao vivo e atualizados há menos de 3 minutos; caso contrário mostra-se o minuto conhecido e «atualizado há X min» (secções 3.1 e 8.6).

**D13 — Notícias: feeds desligados até verificação.** A descoberta de feeds lê só as etiquetas `<link rel="alternate">` da página inicial de cada jornal (autodescoberta RSS), nunca o conteúdo. Cada fonte só se liga depois de o feed funcionar e de os termos serem lidos.

**D14 — Classificações calculadas por nós.** A partir dos resultados, com critérios de desempate configuráveis por competição (incluindo confronto direto reaplicado), deduções e pontos transportados. A tabela do fornecedor serve para validar. Casa e fora calculam-se sempre por nós. *Na Fase 2 ainda não: ver D37.*

**D15 — Worker no Supabase, não na Vercel.** `pg_cron` chama, via `pg_net`, uma Edge Function com o código de ingestão partilhado (TypeScript empacotado com esbuild). Os crons da Vercel Hobby só correm uma vez por dia e não servem para ao vivo.

**D16 — Nome provisório «Relvado»,** num só ficheiro (`src/config/app.ts`).

**D17 — Factos lidos por índice de pesquisa.** A rede desta sessão bloqueia os sites dos fornecedores; a documentação foi lida através de um índice de pesquisa e está datada. A auditoria é obrigatória antes de usar dados reais em produção.

**D18 — Nomes de competições sem patrocinadores.** «Liga Portugal», não o nome comercial (que inclui uma casa de apostas): coerente com a regra de não fazer publicidade a apostas.

**D19 — «Não encontrado» em streaming.** Com Cache Components, a resposta começa em 200 e a página «não encontrado» chega em streaming com `noindex` (documentação do Next.js). Para devolver 404 a sério teria de se validar o endereço no Proxy antes de renderizar; fica para a Fase 7, se fizer falta.

**D20 — Tipografia do sistema.** Sem descarregar fontes: carrega mais depressa (LCP) e todas as fontes de sistema têm números tabulares. Pode mudar-se num só sítio (`--font-sans`).

**D21 — Demonstração relativa à hora atual.** O conjunto demo refaz-se a cada 15 s, para o ao vivo avançar sem fornecedor. É determinístico para a mesma hora (testável).

**D22 — Cores dos dados.** Ratings: rampa de 5 passos de um só tom (azul), validada com o validador de paletas (monotonia, contraste e daltonismo), em claro e escuro, sempre com o número. Estatísticas: a equipa com o valor mais alto fica com a cor de dado e a outra a cinzento; a identidade vem da posição (casa à esquerda), não da cor. Remates: um campo por equipa, para não pôr duas cores a competir.

**D23 — Modo real sem dados inventados.** Enquanto a leitura do Supabase não está ligada, o modo real usa um repositório vazio: a interface diz «Sem dados disponíveis». *Substituída por D33: o modo real lê a base de dados; o repositório vazio fica só para quando não há leitor configurado.*

**D24 — Fuso horário em cookie.** O fuso escolhido no perfil vai num cookie para o servidor desenhar as horas certas (Lisboa ou Açores) sem piscar.

**D25 — Acessibilidade verificada automaticamente.** Os testes de ponta a ponta correm o axe (WCAG 2.2 AA) e falham em problemas sérios ou críticos. Não substitui testar com leitor de ecrã, que fica para a Fase 7.

## 2026-12-20 — Fase 2 (caminho dos dados reais)

**D26 — Uma fonte primária por competição.** Só a fonte primária cria jogos e equipas; as secundárias ligam-se ao que já existe e nunca criam duplicados. O que não se consegue ligar com segurança (dois candidatos parecidos, nomes diferentes, hora diferente) fica registado para revisão em vez de arriscar uma ligação errada. IDs dos fornecedores obtidos sempre das próprias APIs (descoberta), nunca de memória.

**D27 — Resolução por grupo de campos.** Cada fonte guarda a sua última observação de cada jogo; o que se mostra resulta de regras por grupo (`resolve_match`): no resultado, uma fonte que deu o jogo por terminado ganha; senão, a observação fresca mais avançada (estado, depois golos, depois minuto), para uma fonte atrasada nunca fazer o jogo recuar e um golo visto por qualquer fonte aparecer logo. Prioridades numa tabela (ajustáveis sem código). Correções manuais aplicam-se no fim e a sincronização seguinte não as apaga. Resultados finais diferentes entre fontes ficam em `source_conflicts`.

**D28 — Worker protegido por segredo, gravação por funções SQL.** A Edge Function só aceita pedidos com `x-ingestao-segredo` (comparação em tempo constante); grava só através de funções SQL que apenas o `service_role` executa. Um bloqueio na base de dados impede duas execuções ao mesmo tempo. A hora das tarefas vem do relógio do worker, o mesmo com que planeia (testável e coerente).

**D29 — Quota da Highlightly gerida por planeamento.** Em cada minuto o planeamento reserva primeiro os pedidos para onzes, detalhes finais e golos esperados dos jogos de hoje, e reparte o resto pelos minutos de jogo ainda por acompanhar: o intervalo das leituras ao vivo ajusta-se sozinho à quota que sobra. Cada resposta final (detalhe do jogo terminado, onzes confirmados) guarda-se e não se volta a pedir.

**D30 — Eventos e onzes com cuidado.** Um evento cujo minuto foi corrigido pelo fornecedor substitui o anterior (mesmo tipo, lado e jogador, a menos de 5 minutos) em vez de aparecer duas vezes. Onzes só se gravam com as duas equipas. Competições de formação recusam eventos, onzes e estatísticas de jogadores na própria base de dados.

**D31 — Cobertura medida nos jogos com detalhe.** O nível de cada competição e época mede-se nos jogos terminados desde o primeiro jogo com eventos ou onzes (antes disso o fornecedor ainda não estava ligado e baixaria a média sem razão). Com fornecedor licenciado, o nível nunca desce abaixo de C; o nível D é só para competições da comunidade. Revê D6.

**D32 — Leitura só por funções `api_*`, como visitante anónimo.** A app lê através de funções SQL (`security invoker`) com a chave «publishable»: correm com o papel `anon` e as regras RLS, por isso a app não tem forma de ver o que um visitante não pode ver (IDs externos, estado das fontes, filas de moderação). As funções devolvem já a forma do domínio (validada com Zod na app), com origem e hora de cada dado. Regras de menores e de jogadores ocultos aplicadas na própria leitura.

**D33 — Modo real lê a base de dados.** Com `NEXT_PUBLIC_SUPABASE_URL` e a chave publishable (ou `DATABASE_URL`, em desenvolvimento), a app usa o repositório da base de dados. Sem dados, diz «Sem dados disponíveis». Substitui D23.

**D34 — Cache das páginas em memória, com etiquetas e prazos curtos.** `"use cache"` (memória de cada instância, gratuito) com etiquetas (`jogo:<slug>`, `jogos:<dia>`, `classificacao:<slug>`…) e prazos curtos: ao vivo 30 s, páginas 5 min, catálogo 1 h. Não se usa `"use cache: remote"` porque é cobrado por unidade. Depois de gravar, o worker chama `/api/revalidar` (segredo `x-revalidacao-segredo`) com as etiquetas que mudaram, e a página seguinte vem fresca. Se uma instância não receber o aviso, o prazo curto limita o atraso.

**D35 — «Atualizado às…» honesto.** A hora mostrada na lista é a da confirmação mais antiga entre os jogos ao vivo (o dado mais velho que está no ecrã), não a hora a que a página foi desenhada. Se tiver mais de 3 minutos, a lista avisa que os resultados ao vivo podem estar atrasados.

**D36 — Ensaio com dados reais sem rede.** `npm run ensaio-real` (e a integração contínua) cria um PostgreSQL descartável, corre o worker com respostas simuladas dos fornecedores, arranca a app em modo real e verifica com Playwright as páginas, a acessibilidade, a atualização pelo worker e a recusa de `/api/revalidar` sem segredo. Prova o caminho completo; não substitui a verificação com dados reais da secção 13.

**D37 — Classificação: a do fornecedor primário, mais os jogos que ela ainda não tem.** Em modo real mostra-se a tabela gravada da fonte primária (oficial e licenciada), com a hora. O cálculo próprio a partir de todos os resultados (`src/domain/standings.ts`) e a comparação com a do fornecedor ficam para quando houver critérios de desempate guardados por competição e época (`standings_rules`), sem nada fixo no código.

**D39 — Classificação ao vivo em modo real.** À tabela oficial somam-se só os jogos que começaram depois de ela ser lida (a decorrer, ou terminados antes de a fonte a atualizar): um jogo nunca conta duas vezes, mesmo que o fornecedor publique tabelas com jogos em curso. A tabela diz que é provisória e porquê («inclui jogos a decorrer» ou «inclui resultados que ainda não estão na tabela oficial»). Os pontos por resultado vêm da época na base de dados; sem eles, usam-se as regras genéricas (3-1-0). A ordem provisória resolve-se por pontos, diferença de golos e golos marcados, e o aviso diz que é provisória.

**D38 — Nomes de países em português.** Os códigos de área dos fornecedores (PT, ES, GB-ENG, EU…) mostram-se com nomes em português de Portugal (`Intl.DisplayNames` e uma pequena lista para regiões que não são países).


## 2026-12-21 — Fase 3 (profundidade)

**D40 — Rating próprio só quando a fonte não dá rating, e nunca misturado.** Fórmula pura e versionada (`src/domain/rating.ts`, pesos em `src/config/rating.ts`, versão 1): base 6,0, soma de cada grandeza vezes o peso da posição (G, D, M, A), limitado a 1–10, uma casa decimal. Com menos de 15 minutos, sem posição ou sem as estatísticas obrigatórias da posição, mostra «–». Numa tabela de jogo, se a fonte deu rating a algum jogador, fica só o da fonte; senão calcula-se o nosso para todos. As médias da época separam-se por tipo (fonte / Relvado) e por versão da fórmula. Os pesos foram afinados para as médias por posição ficarem próximas (entre 6,6 e 6,9 nos dados demo) e não reproduzem a fórmula de nenhum serviço.

**D41 — Época agregada sem números por baixo.** Um total só aparece se a fonte deu essa estatística em todos os jogos; se faltar num, fica desconhecido. «Por 90» só a partir de 90 minutos. Taxas (precisão de passe, conversão, % de defesas) não mudam com o modo.

**D42 — Características por percentis «mid-rank».** Seis eixos para jogadores de campo (Finalização, Criação, Passe, Drible, Defesa, Duelos), cinco para guarda-redes (Defesas, Eficácia, Golos sofridos — menos é melhor —, Jogos sem sofrer, Distribuição). Cada eixo é a média dos percentis das suas métricas (por 90 ou taxas). Grupo: mesma posição, competição e época, com 450 minutos ou mais; com menos de 20 jogadores no grupo, ou o próprio com menos de 450 minutos, a página explica porquê em vez de desenhar. Pontos fortes (≥ 80) e fracos (≤ 20) mostram a métrica, o valor e o tamanho do grupo; a nota da amostra (quantos, que competição, até que data) está sempre visível. Eixo sem dados não vale zero: não se desenha o vértice.

**D43 — Demo com os dois tipos de rating.** Na demo, a Primeira Liga Demo simula uma fonte que dá rating; a Segunda Liga Demo simula uma fonte que dá estatísticas de jogadores sem rating, para se ver o nosso rating (identificado como «Relvado v1»). As estatísticas demo são coerentes (certos ≤ tentados, golos ≤ remates à baliza, defesas = remates à baliza sofridos menos golos) e cada jogador inventado tem um estilo próprio, para os radares terem forma.

**D44 — Página do jogador.** Identidade com silhueta (nunca foto sem direitos), idade em vez da data de nascimento, campos ausentes escondidos. Separadores Resumo, Estatísticas (total / por jogo / por 90, por ligações: funciona sem JavaScript e o endereço é partilhável), Jogos e Épocas. Transferências, lesões, seleção e títulos não aparecem enquanto nenhuma fonte os der.

**D45 — Página da equipa em separadores.** Visão geral (a decorrer, próximo e último jogo, posição, forma, destaques do plantel), Jogos (por competição, filtro casa/fora), Plantel (por posição, idade, nacionalidade, jogos, golos, rating médio de um só tipo), Estatísticas (casa e fora, médias por jogo com a posição na competição em cada métrica, golos por intervalo de 15 minutos) e Classificação (com a posição por jornada, recalculada com os resultados de cada altura). Separadores sem dados não aparecem; transferências, palmarés e notícias ficam escondidos enquanto nenhuma fonte os der.

**D46 — Estatísticas de equipa honestas.** Médias por jogo calculadas só sobre os jogos em que a fonte deu a estatística, com «em N de M jogos» quando faltam. Posição na competição com empates partilhados e o sentido indicado (1.º = mais golos, menos golos sofridos, menos faltas e cartões). Golos por intervalo só de jogos em que os eventos explicam o resultado inteiro (todos os golos com minuto); descontos contam no fim de cada parte e o prolongamento aparece à parte.

**D47 — Comparador sempre visível, com avisos em vez de bloqueios.** `/comparar` junta 2 a 4 jogadores (`j=slug~competicao`, repetido) ou 2 equipas (`tipo=equipas&e=…&competicao=…`): o endereço é a ligação partilhável e tudo funciona sem JavaScript (pesquisa por formulário GET, escolha de competição e «Remover» por ligações). A comparação aparece sempre, mas um bloco «Comparação pouco justa» explica cada problema: guarda-redes com jogadores de campo (aí não há radar sobreposto nem tabela por métrica, porque os eixos são outros), posições diferentes, menos de 450 minutos, competições de nível diferente ou só diferentes, épocas diferentes, ratings de tipos diferentes (e aí o rating sai da tabela), equipas com menos de 5 jogos. Jogos e minutos não se destacam a negrito: são contexto, não desempenho.

**D48 — Cores do comparador validadas, no máximo 3 sobrepostas.** Três cores de série (`--serie-1..3`: azul, laranja, verde-água), escolhidas fora do ocre de destaque e do magenta «ao vivo», validadas para daltonismo em todos os pares, nos dois temas. Uma quarta cor já não passa a validação, por isso com 4 jogadores há um radar por jogador (uma só cor, a identidade vem do título). A cor nunca está sozinha: legenda com o nome, cor junto ao nome na tabela, e a tabela tem os mesmos números (é a vista em tabela do radar). No claro, o laranja e o verde ficam abaixo de 3:1 contra o fundo; por isso os rótulos e valores estão sempre escritos e a tabela está logo abaixo.

**D49 — Radar de equipas por posição na competição.** Para equipas não há percentis contra um grupo de 20; o radar mostra a posição em cada métrica convertida para 0–100 (1.º = 100, último = 0), com a nota a explicar. Métricas «menos é melhor» já vêm ordenadas nesse sentido.

**D50 — «Como calculamos» gerada da configuração.** A página lê os pesos, a versão, os mínimos e os limites diretamente de `src/config/rating.ts`, `src/domain/caracteristicas.ts` e `src/domain/comparar.ts`: não há uma cópia do texto que possa ficar desatualizada. Uma mudança de pesos muda a página no mesmo commit.

**D51 — Fase 3 em modo real: a base de dados dá os ingredientes, a app calcula.** Uma função `api_season_data(competição, época)` devolve, num formato compacto, os jogos terminados, as estatísticas de equipa por jogo, os golos com minuto e as linhas de cada jogador (valores alinhados com uma lista de chaves). A app calcula o rating, o resumo da época, as características, as estatísticas de equipa e a posição por jornada com o mesmo código da demonstração (`src/data/epoca-real.ts`). Assim há uma só fórmula num só sítio, sem uma cópia em SQL que possa divergir. A leitura é uma por competição e época, em cache com a etiqueta `epoca:<slug>`; o worker só a invalida quando um jogo dessa competição termina ou recebe estatísticas.

**D52 — O rating próprio calcula-se na leitura e nunca se guarda.** Na base de dados só fica o rating da fonte (`rating_kind = 'fornecedor'`, uma casa decimal, só entre 1 e 10). Mudar a versão da fórmula muda todas as páginas ao mesmo tempo, sem migração e sem versões antigas guardadas misturadas com novas.

**D53 — Estatísticas de jogo: só números, e a resposta da fonte substitui a anterior.** `ingest_match_stats` (só o worker a executa) guarda apenas valores numéricos: um valor desconhecido não vira zero. Minutos fora de 0–130 ficam desconhecidos. Os jogadores de um jogo e de uma fonte são substituídos por inteiro (quem a fonte deixou de dar desaparece); as estatísticas de equipa atualizam-se por período. Competições de formação e jogos desconhecidos são recusados. Os adaptadores continuam a devolver `null` até o formato das estatísticas estar confirmado com respostas reais (regra 7): a função está pronta e testada, falta ligá-la.

**D54 — Quem tem página de jogador em modo real.** Qualquer jogador que venha de uma fonte licenciada (num onze ou nas estatísticas) tem página. Fichas criadas pela comunidade não têm (secção 11): no máximo, o nome na ficha do jogo; a pesquisa leva ao plantel da equipa. Fichas escondidas a pedido desaparecem da página, da tabela de jogadores do jogo e dos dados da época. Equipa, número e posição vêm do plantel registado; sem plantel, do jogo mais recente com estatísticas; sem estas, do onze mais recente. A origem mostrada é a dessa fonte (nunca «manual» por omissão quando há fonte). As épocas só vêm de estatísticas gravadas; sem elas, a página diz «Sem estatísticas disponíveis para este jogador.» e não mostra rating nem «Comparar».

**D55 — Plantel de quem jogou e desempate genérico avisado.** Sem plantel registado pela fonte, o separador Plantel da equipa mostra os jogadores que jogaram por ela na época mostrada, com a época de cada um. A posição por jornada usa os critérios guardados da época (`standings_rules`); se não houver, usa critérios gerais (pontos, diferença de golos, golos marcados) e a legenda do gráfico diz isso.

**D56 — «Página não encontrada» com estado 200 em todas as páginas de detalhe.** Como no jogo (D19), a página do jogador e da equipa começam a resposta antes de saber que o endereço não existe; o «não encontrado» chega em streaming com `noindex`. O texto passou a servir para qualquer página («O endereço pode estar errado. Se procuravas um jogo, pode ter mudado de data.»).

**D57 — Eliminatórias calculadas dos jogos, sem regra fixa.** Uma eliminatória junta os jogos das mesmas duas equipas numa ronda (fases do tipo eliminatória ou play-off; sem fases conhecidas, os jogos que não são de jornada nem de grupo). O agregado soma os golos com prolongamento; os penáltis contam à parte. Quem passa vem, por esta ordem: decisão na secretaria (jogo atribuído), penáltis do jogo decisivo, agregado diferente (marcando «após prolongamento» quando o último jogo foi a prolongamento) e, com o agregado igual e sem penáltis conhecidos, a presença na ronda seguinte. Não aplicamos a regra dos golos fora nem outra: quando a fonte não diz e a ronda seguinte ainda não existe, a eliminatória fica sem vencedor. Uma segunda mão por jogar deixa a eliminatória «a decorrer». A árvore ordena cada ronda pela posição dos apurados na ronda seguinte, para os ramos ficarem alinhados.

**D58 — Classificação com vistas geral, casa, fora e forma.** Casa e fora calculam-se dos jogos com os critérios da competição; a forma conta só os últimos N jogos de cada equipa (N = o comprimento da forma das regras), ordenados por pontos, diferença e golos marcados. Zonas, ajustes de pontos e jogos ao vivo só entram na vista geral. As quatro vistas vêm desenhadas do servidor e trocam no browser sem novo pedido. Com várias fases, a mais recente aparece primeiro; cada série ou grupo tem o seu título.

**D59 — Rankings só com eventos que explicam o resultado.** Marcadores, assistências e cartões só contam jogos cujos eventos somam o resultado inteiro e têm marcador em todos os golos (os autogolos não contam para ninguém); quando há jogos sem isso, a tabela diz «Contados N de M jogos». Sem nenhum, a página diz que a fonte não dá eventos. Os empatados nunca se separam: quando o último grupo é grande, resume-se numa linha («Mais 14 jogadores com 2 assistências.»). Cartões ordenam pelos amarelos e depois pelos vermelhos (a segunda amarela conta como vermelho). Jogos sem sofrer vêm dos resultados e existem em qualquer nível de cobertura.

**D60 — Melhores ratings e onze da jornada com um só tipo de rating.** O ranking de ratings usa o da fonte quando existe, senão o nosso na versão mais recente, e exige pelo menos 3 jogos e 40% dos jogos do jogador com mais jogos. O onze da jornada é um 4-3-3 com os melhores ratings por posição, entre jogadores com 45 minutos ou mais, só nas jornadas fechadas (nenhum jogo por jogar ou a decorrer). Se a jornada mistura tipos de rating ou não tem jogadores suficientes numa posição, a página explica em vez de mostrar um onze incompleto.

**D61 — Sem rankings de jogadores na formação e nas competições da comunidade.** Nos escalões sub-19, sub-17 e formação, a página da competição mostra resultados, classificações e números das equipas; marcadores, assistências, cartões, ratings e onze não são calculados (secção 11). O mesmo nas competições de nível D (resultados da comunidade): não sabemos a idade de quem joga, e um menor numa equipa sénior distrital só pode aparecer, no máximo, pelo nome na ficha do jogo. A página explica porquê.

**D62 — Formatos complexos na demonstração.** A Taça Continental Demo tem uma fase de liga única com 14 equipas inventadas (sem confronto direto nos critérios), play-off a duas mãos (5.º–12.º, um decidido nos penáltis) e quartos a duas mãos com um jogo ao vivo. A Taça Demo tem quartos num só jogo (um com prolongamento, outro com penáltis) e meias a duas mãos. O Campeonato Nacional Demo tem duas séries e uma fase de subida com metade dos pontos da 1.ª fase, arredondada por excesso, com a razão escrita em cada equipa. Os números são inventados e só servem para exercitar os formatos; a regra real de cada competição vem sempre dos dados.

**D63 — Página da competição em separadores e endereços partilháveis.** Classificação, Jogos, Eliminatórias, Estatísticas e Onze da jornada, só os que têm dados (numa taça, a árvore vem primeiro). A jornada mostrada (`?jornada=`), o onze (`?onze=`) e a época (`?epoca=`) ficam no endereço; uma época que a competição não tem dá «Página não encontrada».

**D64 — Página da competição em modo real.** `api_competition_page(slug, época)` devolve as tabelas geral, casa e fora tal como a fonte as dá, as fases e as épocas com dados; a forma, os rankings e o onze calculam-se na app com o mesmo código da demonstração, a partir de `api_season_data` (que passou a trazer golos e cartões com jogador e assistência). O tipo de cada fase confirma-se pelos dados: com grupos é de grupos, com classificação é de liga (mesmo que o nome não o diga, ex.: «Fase de campeão»); a ordem é a do primeiro jogo de cada fase. Fichas da comunidade aparecem nos rankings sem ligação; uma ficha escondida tira o jogo dos rankings (os eventos deixam de explicar o resultado) em vez de mostrar o nome. Equipas que nunca ficaram sem sofrer não entram nessa lista.

**D65 — Pesquisa instantânea pelo nosso servidor.** A caixa do topo pede `/api/pesquisa?q=` (rota da app, que usa o mesmo repositório da página `/pesquisa`): o browser nunca fala com o fornecedor nem com a base de dados por outro caminho. A resposta leva só tipo, slug, nome, detalhe e endereço, com cache pública de 5 minutos no alojamento; menos de duas letras não pesquisa. O browser espera 120 ms depois da última tecla, cancela o pedido anterior e guarda as respostas da visita, para voltar atrás sem repetir pedidos. Segue o padrão «combobox» com lista (setas, Enter, Escape; anúncio do número de resultados para leitores de ecrã). Sem JavaScript continua a ser um formulário que abre `/pesquisa`.

**D66 — Resultados agrupados e limitados por tipo.** Equipas, jogadores e competições, por esta ordem (secção 5.11), cada grupo pela relevância e, em empate, por ordem alfabética. Guardam-se no máximo 10 resultados de cada tipo, para que muitas equipas parecidas não escondam jogadores ou competições; a caixa mostra 5 por grupo e «Ver todos os resultados». Quando um grupo chega aos 10, a página diz que mostra os 10 mais parecidos.

**D67 — Pesquisas recentes só no dispositivo.** As últimas 8 pesquisas (a mais nova primeiro, sem repetir a mesma com outros acentos ou maiúsculas) ficam no armazenamento local do browser: guardam-se ao abrir `/pesquisa` com texto e ao escolher um resultado na caixa. Aparecem com o campo vazio e na página da pesquisa, com um botão para limpar. Não vão para o servidor.

**D68 — Ordem das competições escolhida no perfil.** Por omissão, a página inicial segue o `sort_order` do catálogo (Portugal por escalão, UEFA, top-5, resto); no perfil, cada competição sobe ou desce uma posição com botões (sem arrastar, que é difícil com teclado e leitor de ecrã), e «Repor ordem por omissão» apaga a escolha. A escolha fica no dispositivo (ids das competições); uma competição nova entra no fim, pela ordem por omissão, e uma que deixou de existir é ignorada. Os favoritos continuam primeiro. A barra lateral do computador mantém a ordem por âmbito (é desenhada no servidor, que não conhece a escolha).
