# Changelog do CubingHQ

## 15 de dezembro de 2026

### Velocidade
- **Treinos e Gerar 3D carregam só quando são abertos:** o código destas duas páginas (371 KB, ~99 KB comprimidos) deixou de ser carregado e executado em todas as visitas. Na página inicial, num telemóvel médio, a página fica pronta em ~630 ms em vez de ~690 ms e a primeira visita descarrega menos 19%. Com a página carregada e o browser livre, os ficheiros são descarregados em segundo plano (sem correr), para continuarem a funcionar offline.
- **Quem volta ao site deixa de perguntar ao servidor por cada ficheiro:** os scripts e estilos têm no endereço um `?v=` que é o resumo do próprio conteúdo, por isso o service worker passa a servi-los diretamente da cache quando já os tem (a página continua a ser pedida à rede, e uma versão nova é um endereço novo, por isso as atualizações chegam logo). Numa visita de regresso, os pedidos ao servidor descem de 88 para 4 e o primeiro conteúdo aparece em ~320 ms em vez de ~510 ms (num 4G lento: página pronta em ~850 ms em vez de ~1040 ms). As versões antigas de cada ficheiro são apagadas da cache quando chega a nova. O teste do service worker falha se algum `?v=` não corresponder ao conteúdo atual do ficheiro.
- **Cabeçalho de cache para o Vercel:** scripts e estilos com `?v=` são marcados como imutáveis durante um ano, para o browser também não os voltar a pedir (ajuda a segunda visita e browsers sem service worker).

## 14 de dezembro de 2026

### Treinos
- **Curso de algoritmos (estilo lições curtas, pensado para telemóvel):** o primeiro cartão da página Treinos. PLL, OLL, COLL e ZBLL num caminho de lições: cada lição traz dois casos novos (quatro no ZBLL, agrupados pelo caso de cantos) e passa por eles em exercícios pequenos: conhecer o caso, escolher o algoritmo, reconhecer o caso (pelo nome, ou pela imagem a partir do algoritmo), montar o algoritmo com peças e fazê-lo no cubo. As respostas erradas voltam no fim da lição. Cada unidade fecha com um teste, e "Saltar para aqui" deixa passar à frente o que já sabes.
- **XP, meta diária, dias seguidos e corações:** 10 XP por lição (+5 sem erros), 20 por teste; meta diária de 10, 20, 30 ou 50 XP; cinco corações, um perdido por erro e um recuperado a cada 30 minutos ou ao praticar (há também corações ilimitados). Cada caso tem uma força de 0 a 5 que marca quando volta (1, 2, 4, 8, 16 dias), e "Praticar" traz primeiro os casos atrasados e os mais fracos. O estado dos casos é o mesmo da página Algoritmos.
- **Lição em ecrã inteiro no telemóvel:** barra de progresso, botão grande de Verificar/Continuar com a resposta a verde ou a vermelho, teclas 1–4 e Enter no computador.
- **Cubo Bluetooth para aprender:** liga um cubo inteligente (GAN, GoCube / Rubik's Connected, Giiker e outros que o cubing.js conhece) e o exercício "Faz no cubo" segue o setup jogada a jogada, começa o tempo no primeiro movimento e para quando o cubo fica resolvido, com botão para sincronizar. Se o cronómetro já tiver um cubo ligado, é esse que é usado. Ajuda por aparelho: no Android Chrome com Bluetooth e "Dispositivos próximos"; no computador Chrome ou Edge; no iPhone e iPad, onde nenhum browser tem Bluetooth, abrir a página num browser com Web Bluetooth (por exemplo o Bluefy), com botão para copiar o link.
- **Sets de algoritmos com cubo Bluetooth:** no modo Treinar, com um cubo ligado, o setup aparece a acender e o tempo começa e para sozinho.

### Aprender
- **Aprender ZB com cubo inteligente:** no Treinar → Executar há um botão "Cubo inteligente" para ligar um cubo Bluetooth (com a mesma ajuda para iPhone, Android e computador). Com o cubo ligado, o scramble acende jogada a jogada, o tempo começa com o primeiro movimento depois dele, para quando o cubo fica resolvido e o tempo fica guardado no caso; o próximo caso aparece quando voltas a rodar o cubo. O botão "O cubo está resolvido" volta a sincronizar.

## 13 de dezembro de 2026

### Treinos (nova página no menu Treinar)
- **Página Treinos:** uma página nova com pequenos treinos, cada um para uma coisa, organizados por categoria. Abre em `#trainers`, e o último treino usado aparece em "Continuar".
- **Sets de algoritmos:** OLL, PLL, ZBLL, os sets de 2x2 e COLL (tirado dos ZBLL e verificado no modelo do cubo), com cinco modos: Aprender (flashcards com sequência de certas para saber), Treinar (aleatório, ponderado com força e probabilidade de casos novos, ou cada caso uma vez), Reconhecer (nome do caso entre 2 a 10 opções, ou o AUF antes do algoritmo, com imagem que pode desaparecer), Prever (que PLL vem depois do OLL, ou que PLL de arestas depois do COLL) e Revisão. O estado e os tempos de cada caso são os mesmos da página Algoritmos e do Aprender ZB. Seleção de casos por estado e por grupo, com predefinições.
- **Inspeção da cruz:** scrambles cuja cruz mais curta tem exatamente 1 a 8 jogadas, numa cor ou em várias. Cronómetro de inspeção e execução, revelar a solução de uma vez ou jogada a jogada, modo prova (escreves a cruz e é verificada), lote para copiar e revisão por número de jogadas.
- **Seguir a peça** e **Que cor está escondida?:** look-ahead e leitura de cores.
- **Orientação das arestas:** contar as arestas más em F/B, U/D, R/L ou nos três, ou escrever EOs contra o relógio (com NISS).
- **Letras e execução às cegas:** reconhecer a letra de um sticker (esquema Speffz editável, as letras falhadas aparecem mais) e executar pares ou a memo inteira de um scramble, com buffers UFR/UF ou UBL/UR, paridade e DNF.
- **Seguir as jogadas:** triggers a acender ao teu melhor TPS ou a um TPS alvo, com contagem 3-2-1 e triggers editáveis.
- **Contra-relógio:** uma fila de casos num só cronómetro, com tempo alvo por caso e o cartão em que devias estar aceso.

### Aprender
- **Aprender ZB:** um novo separador na página Aprender com os 472 ZBLL, por subset e por grupo COLL. Cada caso é desenhado a partir do seu algoritmo (o mais votado no SpeedCubeDB) e diz que dois lados olhar para o reconhecer, que casos parecidos tem, e que casos resolvem o seu inverso e o seu espelho.
- **O meu algoritmo e notas:** em cada caso podes guardar o teu próprio algoritmo (só é usado se resolver mesmo o caso) e uma mnemónica.
- **Treino com repetição espaçada:** flashcards de reconhecimento com AUF aleatório; "Não sabia", "Hesitei" ou "Sabia" decide quando o caso volta. O progresso é o mesmo da página Algoritmos.
- **Treino de execução no Aprender ZB:** o treino com cronómetro da página Algoritmos passa a estar também no separador Treinar, como modo "Executar": scramble, cronómetro, tempos por caso (os mesmos da página Algoritmos) e teclas 1 · 2 · 3 para marcar o caso.

## 9 de dezembro de 2026

### Cronómetro
- **Importar do csTimer:** traz as sessões e os tempos de um ficheiro exportado do csTimer. Se voltares a importar, só entram os tempos novos.
- **Recordes pessoais e "Novo PB!":** os melhores single, ao5, ao12 e ao100 de cada evento, somando todas as sessões, com um aviso quando bates um PB.
- **Stackmat e GAN Smart Timer:** o cronómetro arranca e para com um timer físico, ligado por cabo (microfone) ou por Bluetooth.
- **Cruz mais curta:** mostra a cruz ótima do scramble, em cada cor.
- **Desafio diário:** o mesmo scramble para todos, uma tentativa por dia, com classificação.
- **Sincronização:** com sessão iniciada, os tempos ficam guardados na conta e aparecem nos outros dispositivos.

### Cubo virtual
- +2 e DNF nos tempos do modo livre. A média passa a contar os +2.

### Conta e perfil
- **Perfil público:** uma página própria em `#u/<nome>`, com os teus recordes no CubingHQ e os resultados WCA.
- **Confirmação do email:** obrigatória para ter amigos, grupos, perfil público e alertas.
- **Os teus dados:** "Descarregar os meus dados" e "Apagar a minha conta".
- **Segurança:**
  - bloquear pessoas;
  - denunciar mensagens, perfis e pessoas;
  - silenciar alguém no chat do Battle.

### Competições
- **Alertas por email:** quando é anunciada uma competição nos teus países, e no dia antes de abrirem as inscrições.

### Site
- **Instalar a app:** convite discreto a partir da 2.ª visita (Chrome, Edge e Android) e instruções no iPhone. A app ganhou os atalhos "Desafio diário" e "Cubo virtual".
- **Novos idiomas:** Espanhol e Português do Brasil, com um menu de idiomas. Na primeira visita, a língua segue a do browser.
- **Reportar um problema:** formulário no rodapé, que mostra o que é enviado (página, browser, ecrã).
- **Registo automático de erros:** os erros JS são registados sem dados pessoais e chega um resumo diário a quem gere o site.

## 7–8 de dezembro de 2026

- **Nova página inicial:**
  - cubo 3D animado;
  - último recorde mundial em destaque;
  - ferramentas e percurso (aprender, treinar, desafiar, competir);
  - guias.
- **Cubo virtual:**
  - os tempos do modo livre ficam guardados, com ao5 e ao12, e podem ser apagados;
  - visual plano com vista de frente, como no csTimer, por isso a camada de baixo (aresta DF incluída) vê-se pelos espaços;
  - os movimentos são instantâneos;
  - rodar o cubo inteiro não arranca o relógio.
- **Duelos no cubo virtual:** podes jogar como convidado.

## 4–6 de dezembro de 2026

- **Cubo virtual (novo):** um 3x3 que se roda por toque, rato ou teclado (as teclas do csTimer). Tem estes modos:
  - **Aprender a resolver:** o método para principiantes passo a passo, com dicas no próprio cubo;
  - **Duelo:** 1v1 online com o mesmo scramble e links de convite;
  - **Casos:** treino de OLL e PLL a partir da tua lista "A aprender";
  - **Análise da resolução:** tempo por fase, TPS, repetição e dicas.
- **Aprender (#tutorial):** guia para principiantes em 8 passos, com cubos 3D interativos.
- **Gerar 3D:** transforma uma reconstrução (3x3, 4x4 ou Pyraminx) num vídeo vertical, sincronizado com o vídeo original.
- **Algoritmos:** marca cada caso como sei, a aprender ou não sei, vê o progresso de cada conjunto e treina mais os casos fracos.

## 2–3 de dezembro de 2026

- **Notícias (#news):** recordes, competições, anúncios da WCA e vídeos da comunidade, atualizados todos os dias.
- **Recordes:**
  - recordes batidos com uma nacionalidade anterior passam a ser atribuídos corretamente;
  - a célula da média em MBLD foi retirada.
- **Algoritmos:** os casos de 4x4 e 5x5 aparecem direitos e os casos de 4x4 que estavam partidos foram corrigidos.
- **Simulação:** o histórico passou para dentro da própria simulação.
- **Cube Fights no mesmo dispositivo:** a inspeção começa assim que os dois estão prontos.
