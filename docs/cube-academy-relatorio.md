# Relatório: o que a CubingHQ pode aprender com o cube.academy

Data: 2 de janeiro de 2027. Maquetes em [`cube-academy-layouts/`](cube-academy-layouts/).

## As 3 mudanças a fazer primeiro

1. **Juntar Learn, Guides, Algorithms e Trainers num só percurso.** Hoje o mesmo assunto está em quatro sítios. O PLL, por exemplo, tem um guia, uma página com os casos, uma lista para marcar o que se sabe e um treino. Quem começa não sabe por onde ir. O conteúdo já existe: falta pô-lo por ordem. Maquete: [Learn A](cube-academy-layouts/learn-a-percurso.html).
2. **Dar uma página a cada passo do tutorial, com prática.** O `#tutorial` tem os oito passos numa só página, com cerca de 29 300 px de altura a 390 px. Ao voltar a abri-la, começa-se no topo, porque o passo em que se ia não fica guardado. Maquete: [aula da cruz amarela](cube-academy-layouts/aula-cruz-amarela.html).
3. **Perguntar a quem chega o que quer fazer.** Os dois botões de destaque da Home são "Começar a cronometrar" e "Experimentar o cubo virtual". Aprender a resolver só aparece mais abaixo. Maquete: [Home da primeira visita](cube-academy-layouts/home-primeira-visita.html).

**Versão do Learn recomendada: a A, o percurso.** Responde a "o que faço a seguir?", que a CubingHQ hoje não responde. A B, a biblioteca, serve melhor quem já sabe o que procura. A pesquisa da B pode entrar mais tarde na A.

## Como foi feita a análise

- Os dois sites foram vistos no Chromium a 1280 px e 390 px, sem sessão iniciada.
- No cube.academy: página inicial, listas de aulas e de algoritmos, um caso de PLL e a página de abertura de um exame. As duas aulas completas foram [How to Solve the Rubik's Cube](https://cube.academy/lessons/beginner-method), nos oito passos, e [Step 1: The White Cross](https://cube.academy/lessons/beginner-plus-first-layer).
- **Não foi visto:** os vídeos a correr, os separadores "Examples" por dentro, as perguntas dos exames, a prática e as aulas pagas. Os vídeos dependem de servidores bloqueados nesta máquina; a prática pede conta e as aulas pagas pedem compra.
- A CubingHQ foi vista numa cópia local, em português.
- Não há dados de utilização neste relatório. O impacto e o esforço são estimativas.

## O que o cube.academy faz bem

| O quê | Onde |
|---|---|
| As aulas estão em cursos pequenos e numerados, com a duração de cada um. Vê-se o que falta antes de começar. | [Lista de aulas](https://cube.academy/lessons), separador CFOP |
| Cada aula mostra o resto do curso ao lado e a aula seguinte. No telemóvel, esse índice abre com um botão. | [Beginner F2L](https://cube.academy/lessons/f2l-basics) |
| A aula divide-se em passos, e cada ideia tem duas ou três frases e um cubo animado ao lado. | [Beginner Method](https://cube.academy/lessons/beginner-method) |
| O passo escrito tem uma ligação para o minuto certo do vídeo. | [Beginner Method](https://cube.academy/lessons/beginner-method) |
| O curso inicial tem um exame de 10 perguntas, com nota mínima de 90 %. | [Exame](https://cube.academy/lessons/beginner-method-exam) |
| A página do PLL diz a quem está a começar para ir primeiro ao PLL em dois passos. | [PLL](https://cube.academy/algorithms/pll) |
| O menu lateral é curto e separa aprender de treinar. | [Página inicial](https://cube.academy/) |

## O que o cube.academy faz mal

| O quê | Onde |
|---|---|
| O botão principal da página inicial é "Create account". Não há, no primeiro ecrã, um botão para aprender. | [Página inicial](https://cube.academy/) |
| A página inicial avança ecrã a ecrã, e as aulas só aparecem no quarto. | [Página inicial](https://cube.academy/) |
| O curso pago deixa abrir o passo 1 e pede 9,99 dólares no passo 2. O preço não aparece no cartão do curso. | [White Cross](https://cube.academy/lessons/beginner-plus-first-layer) |
| Praticar um algoritmo obriga a criar conta. | [T Perm](https://cube.academy/algorithms/pll/t-perm) |
| Os exames do CFOP que vimos no separador CFOP estão marcados "Coming Sune", e as aulas avançadas ainda não saíram. | [CFOP](https://cube.academy/lessons?tab=cfop-1), [Advanced](https://cube.academy/lessons?tab=cfop-2) |
| Há aulas que são só um vídeo e uma frase. Sem o vídeo, não se aprende nada. | [Beginner F2L](https://cube.academy/lessons/f2l-basics), [2-Look OLL](https://cube.academy/lessons/2-look-oll) |
| O contador de visualizações e o convite "PLL Recognition" flutuam por cima dos cartões. | [Aulas](https://cube.academy/lessons), [PLL](https://cube.academy/algorithms/pll) |

## Onde a CubingHQ já está à frente

- O tutorial e os treinos são grátis e não pedem conta.
- O tutorial existe nos cinco idiomas, em texto e com cubos que se controlam jogada a jogada.
- O texto explica o porquê e o que fazer quando corre mal. Os algoritmos são verificados por testes.
- Há treinos de inspeção, look-ahead e execução, e uma simulação de competição.

As ideias abaixo mudam sobretudo a ordem e a ligação entre estas peças. O `CHANGELOG.md` foi lido para não repetir o que existe.

## Ideias, por prioridade

Esforço: **S** é até um dia, **M** alguns dias, **L** uma semana ou mais.

| # | O que muda | Onde | Impacto | Esforço |
|---|---|---|---|---|
| 1 | **Percurso único** em seis etapas: ler, memorizar, treinar e saber quando avançar | Nova página Learn; menu em `index.html`, `guides/`, `algorithms/` e `timer.html` | Alto | L |
| 2 | **Uma página por passo**, com cubo, casos e passo seguinte | `#tutorial`: `guide.js`, `guide-data.js` | Alto | M |
| 3 | **Três entradas na Home** para quem não tem tempos guardados: aprender, melhorar, cronometrar | `index.html`, ao lado do que `home-today.js` já decide | Alto | M |
| 4 | **Guardar o passo** do tutorial no aparelho e mostrar "Continuar no passo 5" | `guide.js`, `home-today.js` | Alto | S |
| 5 | **Prática no fim de cada passo:** reconhecer o caso e repetir no cubo, sem nota mínima nem conta | `guide.js` | Alto | M |
| 6 | **Aprender na barra de baixo do telemóvel.** Hoje está dentro de "Mais" | `mobile-nav.js` | Médio | S |
| 7 | **"Passa à frente quando…"** no fim de cada guia e set, com a ligação seguinte | `guides/`, `algorithms/`, `scripts/learn_pages.js` | Médio | S |
| 8 | **Ligar os dois tutoriais.** O 3D e o escrito ensinam os mesmos oito passos; cada passo de um devia abrir o mesmo passo do outro | `guide.js`, `guides/how-to-solve-a-rubiks-cube.html` | Médio | S |
| 9 | **Traduzir os guias.** O menu aparece em português e o texto em inglês. Começar pelos dois primeiros da etapa 2 | `guides/`, `scripts/learn_guides.js` | Alto fora do inglês | L |
| 10 | **Aviso de cookies mais baixo no telemóvel.** Ocupa 368 dos 844 px do ecrã na primeira visita | `consent.js` e o estilo do aviso | Médio | S |
| 11 | **Decidir o futuro do curso de algoritmos** que já está feito mas escondido ("em manutenção"). Pode ser a etapa 4 do percurso | `tr-path.js` | Médio | M |
| 12 | **Pesquisa em todo o Learn**, por parte do solve e por tipo | Página Learn, como na maquete B | Médio | M |

Ordem sugerida: 4 e 6 primeiro, por serem pequenas; depois 2, 5 e 1; a 3 no fim, quando houver para onde levar as pessoas.

### O que não recomendo copiar

- Contas obrigatórias para praticar, e um curso inicial pago a meio.
- Níveis e pontos como motivo para estudar. As moedas e as conquistas da CubingHQ já cobrem isso.
- Vídeo como única explicação. Custa a produzir em cinco idiomas.

## As maquetes

| Ficheiro | O que mostra |
|---|---|
| [`learn-a-percurso.html`](cube-academy-layouts/learn-a-percurso.html) | Learn A: as quatro secções juntas em seis etapas. **Recomendada** |
| [`learn-b-biblioteca.html`](cube-academy-layouts/learn-b-biblioteca.html) | Learn B: biblioteca com pesquisa e filtros por parte do solve |
| [`aula-cruz-amarela.html`](cube-academy-layouts/aula-cruz-amarela.html) | Aula com explicação, cubo 3D, algoritmo e prática |
| [`home-primeira-visita.html`](cube-academy-layouts/home-primeira-visita.html) | Home de quem chega pela primeira vez |

**Para as abrir:** na raiz do repositório, corre `python3 -m http.server 8000` e abre `http://localhost:8000/docs/cube-academy-layouts/learn-a-percurso.html`. O tema muda no botão do topo ou com `?tema=light` no endereço.

- Usam as folhas de estilo, as cores e o cubo 3D da CubingHQ. Nenhum texto, imagem ou código vem do cube.academy.
- As contagens de casos e algoritmos são as que o site já mostra. O progresso começa a zero e não fica guardado.
- Só há uma aula desenhada, o passo 5. Nas maquetes, as ligações para os outros passos abrem essa aula ou o percurso.
- Estão só em português. No site, os textos teriam de entrar nos cinco idiomas.
- A barra de cima mostra o menu proposto e não o atual.

**Verificação:** cada maquete foi aberta a 1280 px e 390 px, nos temas claro e escuro. Não há texto cortado, elementos fora do ecrã nem texto com contraste abaixo de 4,5. Os botões, os filtros, a pesquisa, o cubo e as ligações internas também foram experimentados.
