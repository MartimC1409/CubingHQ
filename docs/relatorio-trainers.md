# Relatório: os trainers do solved.no recriados no CubingHQ

Data: 13 de dezembro de 2026 · branch `claude/hopeful-pascal-ypi45p`

O levantamento completo está em [`solved-no-levantamento.md`](solved-no-levantamento.md). O solved.no tem 137 trainers, para 14 puzzles e vários métodos. Concentrei-me no 3x3, que é onde o CubingHQ tem dados (`algorithms.js`) e um modelo do cubo (`zb-core.js`, `vcube-model.js`, `cross-solver.js`). Também entram os sets de 2x2 que já estavam em `algorithms.js`.

Não copiei código, textos, imagens, logótipos, nome nem marca do solved.no. Todo o código é novo e escrito de raiz. Os textos são meus, em en, pt e es. O aspeto usa as variáveis e os componentes do CubingHQ (`btn`, `form-input`, `--clr-*`, `--vg-*`). Também não descarreguei a base de algoritmos do solved.no: os algoritmos vêm de `algorithms.js`, cuja fonte é o SpeedCubeDB. O COLL é tirado desses ZBLL.

## Onde ficou cada coisa, e porquê

- **Página nova "Treinos" (`#trainers`)**, no menu Treinar, logo a seguir a Algoritmos. É uma página de cartões por categoria: Algoritmos, Inspeção, Reconhecimento e look-ahead, Execução, Às cegas e FMC. Ficou numa página própria por três razões:
  - os trainers são pequenos, independentes e muitos;
  - a página Algoritmos já tem o seu fluxo (escolher o set, treinar);
  - a página Aprender é sobre métodos e explicações.
- **Os sets de algoritmos** estão nos Treinos, mas não duplicam o progresso. O estado e os tempos de cada caso vão para o `AlgProgress`, com a mesma chave da página Algoritmos e do Aprender ZB (`evento|set|nome`). Um ZBLL marcado como "sei" num sítio aparece como sabido nos outros dois. O treino ponderado usa os mesmos pesos (`AlgProgress.weights`).
- **O Aprender ZB** (flashcards e o modo "Executar" com cronómetro) ficou como estava. Não o refiz: o trainer de sets é genérico e partilha com ele o progresso dos 472 ZBLL.

## Tabela de funcionalidades

Estado: **feito**, **parcial** (com o que falta) ou **não feito** (com o motivo).

### Página e definições gerais

| Funcionalidade do solved.no | No CubingHQ | Estado |
|---|---|---|
| Catálogo de trainers por puzzle e método | Página Treinos, cartões por categoria | Parcial: só 3x3, mais os sets de 2x2 |
| Lista de recentes | Botão "Continuar: …" com o último trainer | Feito, mas só guarda o último |
| Secções que se recolhem | — | Não feito: com 10 cartões não faz falta |
| Cor de baixo e neutralidade | Inspeção da cruz (6 cores, branco/amarelo, qualquer cor); Que cor (fixa, y, x2 y, 24) | Parcial: não há uma definição global |
| Imagem do scramble: mostrar ou esconder | Caixa "Imagem" em cada trainer | Feito |
| Tipo de imagem (3D, topo, caixa…) | Cada trainer tem a sua (planificação, 3 faces em 3D, vista de cima da última camada) | Parcial: não se pode escolher |
| Precisão do cronómetro e tempo a segurar o Espaço | — | Não feito: o cronómetro dos treinos arranca logo |
| Triggers com nome | Seguir as jogadas: triggers editáveis, com nome | Parcial: os nomes não aparecem dentro dos algoritmos dos outros trainers |
| Esquema de letras BLD, buffers | Esquema editável (Speffz por defeito); buffers UFR/UF ou UBL/UR | Parcial: sem prioridades de quebra de ciclo à escolha (é pela ordem das letras) |
| PWA / offline | O service worker do site já guarda os ficheiros | Parcial: não há um pacote só dos treinos |

### Trainer de algoritmos

| Funcionalidade do solved.no | No CubingHQ | Estado |
|---|---|---|
| Sets 3x3: OLL, PLL, ZBLL | Sets de algoritmos | Feito |
| COLL | Tirado dos ZBLL: 40 casos, cada algoritmo verificado no modelo | Feito |
| Sets 2x2 (CLL, EG-1, EG-2, Ortega) | Sets de algoritmos (imagem só dos cantos, planificação) | Feito |
| F2L, Advanced F2L, WV, 2GLL, ZBLS, CMLL, TTLL, sets de ZZ/APB/Roux… | — | Não feito: `algorithms.js` não os tem (o ZBLS está vazio). Escrever centenas de casos à mão sem fonte verificada seria arriscado |
| Sets de 4x4, Pyraminx, Megaminx, Square-1, Skewb, FTO | — | Não feito no trainer: não há modelo destes puzzles para desenhar e verificar. Continuam na página Algoritmos |
| Seleção de casos, filtros por estado, subsets | Escolher por estado ("por aprender", "a aprender", "sei"), por grupo ou caso a caso | Feito |
| Predefinições com nome | "Guardar escolha como…" por set | Feito |
| Algoritmo principal por caso (estrela) | — | Não feito: usa o algoritmo de `algorithms.js` (o Aprender ZB já tem "o meu algoritmo" para os ZBLL) |
| Ordem arrastável e AUF por caso | — | Não feito no trainer de sets (o contra-relógio tem ordem) |
| Learn | Aprender: flashcards com intervalo na sessão; N certas seguidas (1–10) → "sei" | Parcial: o critério é por certas seguidas e não pela média de tempo |
| Drill Normal | Treinar, ordem aleatória | Feito |
| Drill Weighted, força, probabilidade de caso novo | Treinar ponderado: Leve, Média, Forte, Extrema; 30–70 % | Feito |
| Drill Recap | "Cada caso uma vez", com barra e os mais lentos no fim | Parcial: sem repetições N vezes nem retomar a meio |
| Repetir o caso anterior, Quick Mode, Verify, confettis | — | Não feito |
| Esconder o algoritmo até parar, AUF aleatório | Opções do Treinar | Feito |
| Recognition, Name (2–10 opções) | Reconhecer: nome do caso, com as opções parecidas primeiro; teclas 1–9 | Feito |
| Recognition, Pre-AUF | Reconhecer: AUF antes; aceita todos os AUF certos (casos simétricos) | Feito |
| Flash (0–2 s) | "A imagem fica (s)" | Feito |
| Predict (Sim/Não: "este algoritmo leva de A a B?") | Prever: que PLL fica depois do OLL; que PLL de arestas depois do COLL | Parcial, feito de outra maneira (ver abaixo) |
| Review 3D com TPS | — | Não feito: o cubo virtual (`vcube`) ainda não está ligado aos treinos |
| Review (estatísticas por caso) | Revisão: estado (editável), vezes, média e melhor, por qualquer ordem; apagar tempos | Parcial: sem gráfico de evolução nem quebra por AUF |
| Média, melhor, ao5/12/100 | Bloco de estatísticas comum | Feito |
| Backup em ficheiro | — | Não feito: os dados ficam no browser e o `AlgProgress` já sincroniza com a conta onde o site o faz |

### Inspeção

| Funcionalidade do solved.no | No CubingHQ | Estado |
|---|---|---|
| Cruz com exatamente N jogadas | Inspeção da cruz, N de 1 a 8 | Feito |
| Cor e neutralidade | 6 cores, branco/amarelo, qualquer cor | Feito |
| Modo Normal com revelar, "Next Move" | Revelar tudo (até 6 soluções) ou jogada a jogada | Feito |
| Cronómetro: inspeção e/ou execução | Desligado, inspeção, ou inspeção e execução | Feito |
| Modo prova (escrever a solução) | Prova: escreves a cruz como seguras o cubo e é verificada no modelo | Parcial: verifica no fim e não jogada a jogada, sem orçamento de tempo |
| Batch (lista para copiar), PDF | Lote: N scrambles com a cruz mais curta, para copiar | Parcial: sem PDF |
| Review por número de jogadas | Revisão: tentativas, sucesso, médias de inspeção e execução | Feito |
| Scrambles guardados com notas | — | Não feito |
| xcross, xxcross, pseudo-xcross, EOCross, EOLine, primeiro bloco Roux, CPLine… | — | Não feito: precisam de um solver de bloco que o site ainda não tem (o `cross-solver.js` só faz a cruz) |
| Inspeção de outros puzzles | — | Não feito: não há modelo |

### Os outros trainers

| Funcionalidade do solved.no | No CubingHQ | Estado |
|---|---|---|
| Track the Piece | Seguir a peça: canto, aresta ou qualquer; aleatório ou inserções de F2L editáveis; "a peça mexe-se em cada jogada"; certo, peça certa mas rodada, ou errado; a ronda seguinte parte da resposta | Feito |
| Track the Piece: arrastar para o lado | Clicar no sticker | Parcial: escolhe-se o sticker em vez de arrastar |
| Guess the Color | Que cor está escondida?: centros (24 orientações) e um canto (U, F ou R escondido, centros, orientações, saltar quando o topo coincide); teclas ← → | Feito |
| Teclas remapeáveis | — | Não feito |
| Free Pair | — | Não feito: precisa de uma lista de algoritmos de F2L por caso, que o site não tem |
| Infinite F2L | — | Não feito: precisa de smart cube e de dados de F2L |
| Follow the Moves | Seguir as jogadas: 3-2-1, parênteses ou nomes, acender ao melhor TPS ou a um TPS alvo, imagem do fim, DNF, TPS | Feito |
| Follow the Moves: cores e probabilidade por trigger | — | Parcial: os triggers são escolhidos com a mesma probabilidade |
| Time Attack | Contra-relógio: cartões de qualquer set, ordem (subir, descer, baralhar), alvo global ou por cartão, AUF por cartão, tamanho, o cartão aceso, tempos por lista, predefinições | Feito (ordem com botões em vez de arrastar) |
| EO Trainer: contar | Orientação das arestas: F/B, U/D, R/L ou os três; teclas 0–6; cronómetro; histórico | Feito |
| EO Trainer: escrever EOs com NISS | Escrever EOs em X minutos; parênteses = inverso; cada linha verificada | Parcial: o cubo não se atualiza enquanto se escreve |
| CEOR EO (OH) | — | Não feito: é muito específico; o EO normal cobre a contagem |
| 3BLD Recognition | Letras às cegas: cantos, arestas ou ambos; "smart selection"; letra por tecla ou toque | Feito |
| 3BLD Execution | Execução às cegas: um par ou a memo inteira de um scramble, ordem dos tipos, paridade, DNF, ao5/12/100 | Feito |
| 3BLD: twists e flips com 1 letra | — | Parcial: os twists e flips aparecem como quebra de ciclo (2 letras) |
| OPA, OLL Predicter, Last X Edges (4x4–7x7) | — | Não feito: não há modelo de 4x4 ou maior |

### Integrações

| Funcionalidade do solved.no | No CubingHQ | Estado |
|---|---|---|
| Smart cube nos trainers | — | Não feito: o `smartcube.js` do cronómetro podia ligar-se ao Treinar e à Inspeção. É a sugestão nº 1 |
| Conta: "sei" no perfil | O `AlgProgress` é o mesmo da página Algoritmos | Parcial: tem o alcance que o `AlgProgress` já tinha |
| Exportar | Lote da cruz para copiar | Parcial |
| Telemóvel: tocar no cronómetro, botões grandes | Todos os cronómetros dos treinos aceitam toque; testado a 390 px sem scroll horizontal | Feito |

## O que ficou diferente de propósito

- **Uma página de treinos com o aspeto do CubingHQ**, e não uma cópia da navegação por puzzle e método. Com 10 trainers, as categorias ajudam mais do que 14 puzzles quase vazios.
- **Prever.** Não fiz o "Sim/Não: o algoritmo leva de A a B?". Fiz a pergunta que um cuber faz de verdade: depois deste OLL, que PLL vem? (e depois deste COLL, que EPLL vem?). Treina a mesma leitura do caso e tem uma resposta única, verificada no modelo.
- **COLL a partir dos ZBLL** em vez de uma lista nova. Para cada caso de cantos, fica o ZBLL mais curto cujas arestas acabam resolvidas. Os 40 algoritmos são verificados nos testes: resolvem os cantos e deixam só um PLL de arestas.
- **Aprender por "N certas seguidas"** em vez da média de tempo. O critério é mais claro para quem está a decorar. Os tempos ficam no Treinar.
- **Ordem do contra-relógio com botões (↑ ↓) em vez de arrastar**, porque funciona igual no rato, no toque e no teclado.
- **Twists e flips como quebra de ciclo**, porque é a forma mais comum de os fazer, e porque o teste garante que a memo resolve sempre as peças.
- **Scrambles da cruz com 27 a 33 jogadas** em vez de cerca de 20. São feitos assim: scramble, depois a sua cruz, depois o inverso de N jogadas. É a forma de garantir exatamente N, e cada scramble é confirmado pelo solver. Para N = 8 usam-se scrambles aleatórios, que têm 20 jogadas.

## Ficheiros

**Criados**
- `tr-core.js`: textos, estatísticas, scrambles, desenhos (planificação, 3D, última camada), cronómetro, armazenamento e registo dos trainers.
- `tr-hub.js`: a página Treinos.
- `tr-algs.js`: os sets de algoritmos.
- `tr-cross.js`: a inspeção da cruz.
- `tr-track.js`: seguir a peça.
- `tr-color.js`: que cor está escondida.
- `tr-eo.js`: a orientação das arestas.
- `tr-bld.js`: letras e execução às cegas.
- `tr-follow.js`: seguir as jogadas.
- `tr-attack.js`: o contra-relógio.
- `trainers.css`: o estilo, com as variáveis do `emerald-ui.css`.
- `scripts/test_trainers.js`: os testes.
- `docs/solved-no-levantamento.md`, `docs/relatorio-trainers.md` e `docs/capturas-trainers/` (22 imagens).

**Alterados**
- `index.html`: o botão no menu Treinar, a secção `#trainers-view`, os scripts e o CSS, e a rota `#trainers` no arranque.
- `timer.html`: o mesmo botão no menu.
- `app.js`: a vista `trainers` (hash, menu, abrir e pausar).
- `i18n.js` e `i18n-es.js`: `nav.trainers` e `trn.navTitle`.
- `scripts/test_nav_menus.js`: o botão novo no grupo Treinar.
- `package.json`: `test_trainers.js` no `npm test`.
- `CHANGELOG.md`: a entrada de 13 de dezembro.

Cada trainer tem os seus textos em en, pt e es no próprio ficheiro, como faz o `zb-learn.js`. O pt-BR usa o pt, porque não há diferenças nestes textos. Correu-se `node scripts/version_assets.js` depois de cada mudança.

## Testes

O `scripts/test_trainers.js` tem 78 verificações:

- **Estatísticas:** média, melhor, ao5 com DNF, melhor ao5 e formato.
- **Scrambles:** nunca a mesma face duas vezes seguidas; `simplify`; planificação do cubo resolvido.
- **Seguir a peça:** 200 rondas. O sticker acaba onde a ronda diz, confirmado pelas cores da peça e não pela cópia marcada.
- **Cor:** a resposta está sempre entre duas opções diferentes; 24 orientações.
- **EO:**
  - 0 no cubo resolvido, 4 depois de F, U ou R;
  - sempre par;
  - meias voltas e os outros eixos nunca mudam a contagem;
  - NISS.
- **BLD:**
  - os cantos de Speffz no sentido dos ponteiros do relógio;
  - em 300 scrambles, a memo resolve todas as peças menos o buffer, com os dois pares de buffers;
  - a paridade dos cantos e a das arestas são sempre iguais;
  - um par nunca toca no buffer;
  - as letras falhadas saem mais.
- **Seguir as jogadas e contra-relógio:** triggers, TPS sem DNF, o cartão aceso.
- **Sets:**
  - 40 COLL (6 por grupo e 4 no H), e cada algoritmo resolve os cantos e deixa só um PLL de arestas;
  - o scramble do Treinar dá o caso certo com qualquer AUF;
  - Prever: 240 rondas iguais ao que o modelo faz;
  - todos os AUF aceites resolvem o PLL;
  - a cache dá cópias.
- **Cruz:**
  - as jogadas "como seguras o cubo" batem com as do scramble nas 6 cores;
  - cruz branca em exatamente N jogadas, para N de 1 a 7;
  - em qualquer cor, exatamente 3;
  - a prova aceita a cruz certa e recusa uma errada.
- **Textos e página:** todas as chaves usadas existem em en, pt e es; os scripts carregam pela ordem certa.

Resultado: **`npm test` passa todo** (58 suites, 0 falhas, entre elas `test_trainers.js` com 78 passed, 0 failed).

No browser, com Playwright, testei todos os trainers em desktop (1280 px) e telemóvel (390 px): não houve erros na consola nem scroll horizontal. Ignorei os pedidos a CDNs externos, que estão bloqueados neste ambiente.

## Capturas de ecrã

Estão em [`docs/capturas-trainers/`](capturas-trainers/) (JPEG, ecrã 2x):

| Trainer | Desktop | Telemóvel |
|---|---|---|
| Página Treinos | ![](capturas-trainers/hub-desktop.jpg) | ![](capturas-trainers/hub-telemovel.jpg) |
| Sets: Aprender | ![](capturas-trainers/algs-desktop.jpg) | ![](capturas-trainers/algs-telemovel.jpg) |
| Sets: Prever | ![](capturas-trainers/algs-prever-desktop.jpg) | ![](capturas-trainers/algs-prever-telemovel.jpg) |
| Contra-relógio | ![](capturas-trainers/contra-relogio-desktop.jpg) | ![](capturas-trainers/contra-relogio-telemovel.jpg) |
| Inspeção da cruz | ![](capturas-trainers/cruz-desktop.jpg) | ![](capturas-trainers/cruz-telemovel.jpg) |
| Orientação das arestas | ![](capturas-trainers/eo-desktop.jpg) | ![](capturas-trainers/eo-telemovel.jpg) |
| Letras às cegas | ![](capturas-trainers/bld-letras-desktop.jpg) | ![](capturas-trainers/bld-letras-telemovel.jpg) |
| Execução às cegas | ![](capturas-trainers/bld-execucao-desktop.jpg) | ![](capturas-trainers/bld-execucao-telemovel.jpg) |
| Seguir as jogadas | ![](capturas-trainers/seguir-jogadas-desktop.jpg) | ![](capturas-trainers/seguir-jogadas-telemovel.jpg) |
| Seguir a peça | ![](capturas-trainers/seguir-peca-desktop.jpg) | ![](capturas-trainers/seguir-peca-telemovel.jpg) |
| Que cor está escondida? | ![](capturas-trainers/cor-escondida-desktop.jpg) | ![](capturas-trainers/cor-escondida-telemovel.jpg) |

## O que falta e o que sugiro a seguir

1. **Smart cube nos treinos.** O `smartcube.js` já liga cubos GAN e outros ao cronómetro. Ligá-lo ao Treinar (arrancar na primeira jogada, parar quando o caso fica resolvido) e à Inspeção da cruz dava o que o solved.no tem de mais forte.
2. **Dados de F2L.** Com uma lista de algoritmos de F2L por caso (de uma fonte como o SpeedCubeDB, com a fonte indicada), passavam a ser possíveis o set F2L, o Free Pair e a inspeção de xcross. Esta última também precisa de alargar o `cross-solver.js` a um par.
3. **Mais sets de 3x3** em `algorithms.js` (2GLL, WV, CMLL, ZBLS), indicando a fonte. Entram sozinhos no trainer de sets e no contra-relógio.
4. **Ligar o leitor 3D** (`vcube`) ao modo Revisão e ao Prever, para ver o algoritmo a ser feito.
5. **Telemóvel no contra-relógio:** com muitos cartões, o cronómetro fica longe deles. Podia fixar-se uma barra com o cartão atual.
6. **Pormenores do solved.no que ficaram por fazer:**
   - recap N vezes e retomar a meio;
   - repetir o caso anterior;
   - gráfico de evolução por caso;
   - prova da cruz jogada a jogada;
   - PDF do lote;
   - triggers com probabilidade;
   - teclas remapeáveis.
