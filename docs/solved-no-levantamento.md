# Levantamento: os trainers do solved.no

Feito a 13 de dezembro de 2026, a partir de https://solved.no/trainers e das páginas de cada trainer. Li o HTML das páginas e os guias de ajuda incluídos no site para perceber o comportamento. Não copiei código, textos nem imagens. Este documento descreve **o que** cada trainer faz, por palavras minhas, para servir de base ao trabalho no CubingHQ.

## 1. A página de trainers

- **Navegação:** escolhe-se o puzzle (2x2, 3x3, 3x3 OH, 4x4, 5x5, 6x6, 7x7, Pyraminx, Skewb, Megaminx, Square-1, FTO, FMC, 3BLD) e depois o método (CFOP, ZB, ZZ, Roux, APB, CEOR, Outros…). A escolha fica guardada no browser (localStorage).
- **Cartões:** cada método mostra cartões de trainers. Os "Algorithm Trainers" e os "Inspection Trainers" abrem uma lista de sets ou passos; os outros abrem um trainer próprio. As secções podem ser recolhidas e esse estado fica guardado. Há uma lista de itens recentes.
- **Definições gerais dos trainers (modal partilhado):**
  - cor de baixo;
  - neutralidade de cor: fixa, dual (x2 y) ou total;
  - imagem do scramble: mostrar, escondida até tocar, ou não desenhar;
  - tipo de imagem: caixa, caixa 3D, 3D, topo ou frente;
  - espessura das linhas;
  - atualização do cronómetro (0,01 s, 0,1 s, 1 s, escondido);
  - tempo a segurar o Espaço antes de armar (0, 0,2, 0,55 ou 1 s);
  - TPS e ângulo do leitor 3D;
  - cubo com ou sem stickers.
- **Triggers:** uma lista de triggers por puzzle (por exemplo `R U R' U'` → "Sexy"). Os algoritmos podem ser mostrados com parênteses, com o nome do trigger ou com o nome entre parênteses retos, e há a opção de separar as voltas duplas. A lista pode ser importada e exportada, e há um mini-jogo de revisão de triggers.
- **Definições de BLD:** o esquema de letras por sticker, os buffers e as prioridades para quebrar ciclos.
- **Offline / PWA:** pacote offline com todos os sets e trainers.

## 2. Catálogo (137 trainers)

| Puzzle | Método | Trainers |
|---|---|---|
| 2x2 | Ortega/Varasano | Algoritmos: OLL, PBL, CLL, EG-1, EG-2, LEG-1, TCLL+, TCLL-. Inspeção: lado, layer, soluções curtas |
| 2x2 | Guimond | Algoritmos: OL5C |
| 3x3 | CFOP | Algoritmos: F2L, OLL, PLL, Advanced F2L, COLL, WV, 2GLL. Inspeção: cross, xcross, pseudo-xcross, xxcross. Track the Piece, Guess the Color, Free Pair, Infinite F2L, Follow the Moves, Time Attack |
| 3x3 | ZB | Algoritmos: ZBLS, ZBLL. Inspeção: os mesmos 4 passos. Guess the Color, Free Pair, Follow the Moves, Time Attack |
| 3x3 | ZZ | Algoritmos: Phasing, TSLE, TTLL, NLS, OCLS, CPLS. Inspeção: EOCross, EOLine |
| 3x3 | Roux | Algoritmos: CMLL, Roux EO. Inspeção: primeiro bloco |
| 3x3 | APB | Algoritmos: LXS, EOPair, dBR Pair, EO (dBR resolvido) |
| 3x3 | Outros | Algoritmos: TOLS, CLL, ELL, TPLS, TLL, Staubach EFSO/CFSO/CFSP/EFSP |
| 3x3 OH | CFOP/ZB/Roux/CEOR/APB | Os mesmos sets em versão OH, mais CEOR EO Trainer; inspeção CPLine, CPFB; sets StripeEO, EOStripe, LXS, DiP |
| 4x4 | Redução | Algoritmos: PPLL, POLL (com "OLL Predicter"). Inspeção: 1.º e 2.º centros. Last X Edges (L2E–L8E). OPA Trainer |
| 5x5, 6x6, 7x7 | Redução | Inspeção (5x5: 1.º centro). Last X Edges (L2E, L3E, L4E, L5E, L8E) |
| Pyraminx | LBL | Algoritmos: LL, L4E, ML4E-R/L, TL4E-B/R. Inspeção: layer, V, soluções curtas |
| Skewb | LBL | Algoritmos: NS, EG-2. Inspeção: layer, soluções curtas |
| Megaminx | Todos | Algoritmos: OLL, PLL. Inspeção: estrela |
| Square-1 | Todos | Inspeção: cubeshape |
| FTO | Bencisco / Nautilus | Algoritmos: 1LP, TCP, L6X, L3C. Inspeção: centro, primeiro bloco |
| FMC | — | EO Trainer |
| 3BLD | — | Recognition Trainer, Execution Trainer |

## 3. O trainer de algoritmos (um só motor para todos os sets)

**O que treina:** qualquer set da lista acima, nos casos escolhidos.

**Seleção de casos (partilhada pelos modos):**
- presets com nome (seleção, ordem, algoritmo principal e AUFs);
- filtros por estado (sabe / a aprender / não sabe, com conta);
- seletor de subsets (T, U, L, Pi, S, AS, H… nos ZBLL, 2GLL, ZBLS, COLL);
- algoritmo principal por caso, marcado com estrela;
- ordem própria, arrastando os casos;
- AUFs permitidos: global, por grupo Baum-Harris ou por caso;
- "1 caso por AUF" (cada AUF conta como um caso à parte);
- slots permitidos (F2L, ZBLS).

**Modos:**
1. **Learn:** introduz casos novos um a um, com o algoritmo à vista. Um caso passa a "aprendido recentemente" quando a média das últimas N resoluções fica abaixo de um limite.
   - Definições: limite em segundos; "média de" N (1–10, predefinido 3); probabilidade de caso novo (30–70 %, predefinido 50 %).
   - "Recently learnt": marcar como sabido no perfil, ou devolver à fila.
2. **Drill:** scramble do caso, cronómetro com o Espaço e a solução escondida até se revelar (pode revelar-se jogada a jogada). Tem três submodos:
   - *Normal*, com a seta ‹ para repetir o caso anterior;
   - *Recap*, que passa por todos os casos escolhidos N vezes (1–10), seguidos ou intercalados, por ordem ou baralhados, com barra de progresso, resumo dos mais rápidos e mais lentos no fim, e retoma de um recap a meio;
   - *Weighted*, em que os casos mais lentos saem mais vezes, com força fraca, média, forte ou extrema.
   - Definições do Drill:
     - cronómetro ligado ou desligado;
     - Quick Mode (esconde o scramble e arranca sozinho), com pausa entre casos e "Verify" (mostra o estado que devias ter obtido);
     - scrambles curtos (só R, U, F, no máximo 14 jogadas) para os sets de slots;
     - confettis nos PB;
     - lista de tempos em cartões ou em tabela.
3. **Predict:** mostra o cubo antes, o algoritmo e o cubo depois. Responde-se Sim ou Não à pergunta "este algoritmo leva de um ao outro?"; metade das rondas é verdadeira.
   - Definições: cronómetro, combos (sequências certas seguidas), teclas, e que stickers se veem (por exemplo, no OLL: só PLL, só cantos ou só arestas).
   - Submodo *Review:* percorre os casos num leitor 3D com TPS ajustável e "Randomize", que reconstrói o caso a partir de outro estado.
4. **Recognition:** o caso aparece num cubo que não roda. Tem dois submodos:
   - *Pre-AUF*: escolhe-se nenhum, U, U2 ou U'. Aceita-se o AUF correto ou só o ótimo, e cada AUF tem a sua tecla;
   - *Name*: escolhe-se o nome do caso entre 2–10 opções (predefinido 4), clicando ou escrevendo as primeiras letras; as opções podem ter imagens.
   - Definições: cronómetro, "flash" (esconde o caso ao fim de 0–2 s), combos, o que reproduzir depois (só o AUF, a solução quando se erra, sempre, nunca) e stickers do set (o resto fica a cinzento).
   - Feedback verde/vermelho e uma faixa de resultados da sessão.
5. **Review (estatísticas):** cartões de resumo, barra sabe / a aprender / não sabe que filtra, e um cartão por caso. O detalhe de cada caso tem evolução do tempo, melhores médias, quebra por AUF, desvio padrão e números de Predict e Recognition. Só leitura.

**Estatísticas:** média, melhor, ao5/ao12/ao100 atuais e melhores; DNF do anterior; apagar tudo.

**Imagens:** cubo 3D, imagem 3D, vista de cima, 3 lados ou 2 lados; stickers coloridos, do set ou todos cinzentos.

**Smart cube:** liga-se por Bluetooth. O cronómetro arranca quando se chega ao caso, na primeira jogada ou depois de um tempo; termina quando o passo ou o cubo fica resolvido; há reset do giroscópio, estabilização e neutralidade.

**Guardado:** no browser, em localStorage e IndexedDB, com backup e restauro por sessão (Learn/Drill, Predict, Recognition) para um ficheiro. Com conta, o estado "sei" vai para o perfil (pedido `toggle_case_known` ao servidor) e os algoritmos vêm de `/api/algorithms`.

**Telemóvel:** tocar na zona do cronómetro substitui o Espaço; os botões trocam de lugar.

## 4. Inspection Trainers (cross, xcross, xxcross, pseudo-xcross, EOCross, EOLine, primeiro bloco, CPLine, CPFB, centros, estrela, cubeshape, V/layer…)

**O que treina:** planear um passo na inspeção. Escolhe-se o comprimento da solução ótima e o trainer dá um scramble cujo passo se resolve exatamente nesse número de jogadas.

**Modos:**
- *Normal:* inspecionar, resolver no cubo real e revelar a solução (jogada a jogada, com "Next Move").
  - Cronómetro: desligado, só inspeção, só execução, ou duas fases.
  - Stickers: todos, ou só as peças do passo.
- *Prova:* introduz-se a solução num cubo no ecrã. Uma jogada só conta se o passo ainda se resolver nas jogadas que faltam; há um orçamento de 2,5 s por jogada e "double turn assist".
- *Smart cube:* resolve-se no cubo real ligado por Bluetooth; uma jogada errada é bloqueada ou mostra-se a solução completa.

**Batch:** gera N scrambles com as soluções, para copiar ou exportar em PDF (com ou sem imagens).

**Review:**
- taxa de sucesso e médias de inspeção e execução por número de jogadas;
- uma lista de tempos que se filtra ("mais de X s de inspeção") e se carrega de novo no trainer como recap sem tempo;
- scrambles guardados, com notas e etiquetas.

**Opções por passo:**
- colocação: frente, baixo ou qualquer;
- slots (FR, FL, BR, BL);
- mostrar a execução mais confortável;
- scrambles curtos;
- espelho do bloco;
- permitir um F;
- só a metade de baixo (Megaminx);
- notação avançada (Skewb).

## 5. Os outros trainers

| Trainer | O que treina | Modos e opções | Estatísticas / guardado |
|---|---|---|---|
| **Track the Piece** | Seguir uma peça durante uma sequência de jogadas | Vê-se o topo; acende um sticker; é dada uma sequência (1–20 jogadas ou soluções de F2L reais); marca-se onde o sticker acaba, carregando no sticker do topo e arrastando para o lado. Opções: canto, aresta ou par; "move each turn"; cronómetro; algoritmos de F2L editáveis em presets. Feedback verde (certo), laranja (posição certa, orientação errada) ou vermelho. A sequência acaba sempre com a peça no topo e o caso seguinte parte da resposta | Pontuação, tempo por jogada |
| **Guess the Color** | Deduzir uma cor escondida | 1x1: um centro escondido num cubo numa das 24 orientações. 3x3: só um canto visível (scramble de 30 jogadas) e adivinha-se o sticker escondido. Escolhe-se entre os 2 botões possíveis (cores opostas). Opções: centros visíveis; neutralidade; canto fixo (DFR/UFL/UBR) ou aleatório; excluir quando o topo coincide; cronómetro; teclas remapeáveis | Acertos / total, %, tempo médio |
| **Free Pair** | Escolher, entre vários algoritmos que resolvem o par FR, um que deixa um par livre noutro slot | Presets de casos e algoritmos (embutidos só de leitura, próprios editáveis), cores por coluna, teclas, modo 2gen, cronómetro | Histórico de tentativas com revisão no leitor; "refazer os errados" (até acertar todos, só errados, ou 50/50 errados/novos); % de acertos |
| **Infinite F2L** | F2L sem fim, num smart cube | Cruz feita com todos os pares baralhados; resolvido um par, aparece outro nesse slot. Opções: 2gen, excluir BL, regeneração atrasada, cronómetro | Por par e por ângulo: tempo médio, jogadas médias, diferença para o algoritmo mais curto; replay de cada solve |
| **Follow the Moves** | Executar sequências de triggers ao ler | Sessões próprias; triggers editáveis com cores e probabilidade de repetição; contagem 3-2-1; parênteses; destacar as jogadas ao ritmo do teu melhor TPS (ou de um TPS alvo); imagem do estado esperado; "não bate certo → DNF" | Média, melhor, ao5, ao12, TPS global e melhor TPS |
| **Time Attack** | Fazer uma série de algoritmos seguidos contra o relógio | Escolhe-se o set (F2L, OLL, PLL, COLL, WV, 2GLL, ZBLL, ZBLS) e os casos; cartões arrastáveis por ordem; tempo alvo por caso (ou igual para todos); AUF por cartão; tamanho dos cartões; durante a corrida destaca o caso que devia estar a ser feito segundo os alvos | Média, melhor, ao5; presets |
| **EO Trainer (FMC)** | Contar arestas mal orientadas e escrever EOs | *Contar*: num scramble, quantas arestas más (sempre par, 0–12) em F/B, U/D, R/L, ou só um eixo. *Escrever*: escrever o máximo de EOs em X minutos (1–60), com o cubo a atualizar enquanto se escreve e notação inversa entre parênteses. Vista 3D, imagem ou nenhuma | Histórico com a tua resposta e a certa |
| **CEOR EO (OH)** | Contar arestas más num estado CEOR | StripeEO ou EOStripe; contar no cubo todo ou só no que se vê (U, F, R); cronómetro; teclas | Acertos / total |
| **3BLD Recognition** | Saber a letra de um sticker | Mostra uma peça num ângulo fixo; responde-se com a letra (clique ou tecla); cantos ou arestas; "smart selection" (os falhados e os lentos aparecem mais) | Acertos, %, tempo médio |
| **3BLD Execution** | Executar sequências de letras | Cantos, arestas, cantos→arestas ou arestas→cantos; uma solução realista inteira ou um só par de letras; twists e flips com 1 ou 2 letras; cronómetro; "reset cube" | Média, melhor, ao5/12/100; DNF |
| **OPA (4x4)** | Detetar a paridade de OLL a partir do scramble | Scramble contínuo de 30 jogadas; responde-se "paridade" ou "sem paridade" (setas); tempo alvo | Acertos, sequências, média, gráfico |
| **OLL Predicter (4x4)** | Prever o OLL que sai depois do algoritmo de paridade | É o modo Predict do trainer de algoritmos aplicado ao POLL | — |
| **Last X Edges (4x4–7x7)** | Emparelhar as últimas 2, 3, 4, 5 ou 8 arestas | Gera estados de redução com exatamente N arestas por emparelhar; posição das arestas; navegação anterior/seguinte; imagem escondida até tocar | Média, ao5/12/100, histórico com scrambles |

## 6. Integrações

- **Smart cubes** (Bluetooth): trainer de algoritmos, inspeção e Infinite F2L.
- **Conta:** estado "sei" no perfil e algoritmos no servidor. O resto fica no browser.
- **PWA / offline:** pacote com tudo.
- **Partilha:** exportação para ficheiro (backup), PDF (batch) e copiar scrambles.
- **Telemóvel:** tocar no cronómetro, arrastar nos stickers (Track the Piece) e reorganização dos botões. As teclas remapeáveis estão escondidas no telemóvel.

## 7. O que o CubingHQ já tinha antes deste trabalho

- **Página Algoritmos:**
  - sets: 2x2 EG e Ortega; 3x3 OLL, PLL, ZBLL; 4x4 paridades; 5x5 L2E; Pyraminx L4E; Megaminx; Square-1; Skewb;
  - trainer com scramble, cronómetro, pista e saltar;
  - estados sabe / a aprender / não sabe;
  - escolha ponderada pelos casos fracos (equivale ao Drill Weighted).
- **Aprender ZB:** flashcards com repetição espaçada (reconhecimento) e execução com cronómetro para os 472 ZBLL; modelo do cubo (`zb-core.js`).
- **Cronómetro:** ao5/ao12/ao100, Stackmat e GAN, e smart cube (`smartcube.js`, com cubing.js).
- **`cross-solver.js`:** a cruz mais curta de um scramble, em qualquer cor (a base para o trainer de inspeção de cruz).
- **Cubo virtual:** modo livre, casos, duelo e tutor.
