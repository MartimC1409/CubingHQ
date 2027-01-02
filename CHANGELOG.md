# Changelog do CubingHQ

## 2 de janeiro de 2027

### Estudo do cube.academy e maquetes para a página Aprender
- **Relatório em `docs/cube-academy-relatorio.md`**, com três mudanças a fazer primeiro e doze ideias por prioridade.
- **Quatro maquetes em `docs/cube-academy-layouts/`:** duas versões da página Aprender, uma aula e a página inicial de quem chega pela primeira vez.
- **O site não muda:** a pasta `docs/` não é publicada.

### Telemóvel: o site todo mais fácil de usar com o dedo
- **Nada começa tapado pela barra de cima:** no telemóvel, o topo de Início, Simulação, Recordes, Notícias, Algoritmos, Aprender a resolver e de outras páginas ficava por baixo dela.
- **O iPhone já não aproxima a página ao tocar num campo:** todos os campos e listas têm letra de 16 px nos ecrãs táteis.
- **Botões com altura para o dedo:** filtros, separadores, opções dos treinos, controlos dos cubos animados e links do rodapé passam a 44 px, ou a 40 px nas jogadas soltas. Com rato fica tudo como estava.
- **Timer com o telemóvel deitado:** o cubo, o relógio e as médias ficam lado a lado. Antes o relógio aparecia por cima dos botões e das médias. Nos telemóveis maiores, o relógio vem antes do desenho do scramble e vê-se sem descer.
- **Cubo virtual com o telemóvel deitado, no modo Livre:** o título e a dica dão lugar ao cubo, que já não fica por cima do texto.
- **Ecrãs estreitos:** o menu de Sobre, Contacto, Privacidade, Termos, Cookies e Reembolsos já não sai do ecrã, e na prática de algoritmos volta a ver-se o tempo de espera escolhido.
- **Letras mais pequenas do site** (barra de baixo, nomes das médias, etiquetas) um pouco maiores no telemóvel.
- `scripts/test_mobile_fit.js` confirma as regras de que isto depende.

### Timer: a entrada manual aceita a vírgula
- **Escrever 1:02,34 guarda 1:02.34**, e 9,8 guarda 9.80. Antes, o primeiro ficava em 1:02.00 e o segundo era recusado.
- **O ponto e os tempos só com algarismos** funcionam como antes.
- `scripts/test_timer_manual_comma.js` confirma tudo isto.

### Batalhas: os nomes aparecem tal como foram escritos
- **Na lista de salas e na tabela de tempos**, os nomes da sala, do anfitrião e dos jogadores aparecem sempre como texto, também quando têm símbolos como &, < ou aspas.
- `scripts/test_battle_room_names.js` confirma tudo isto.

### Desafio diário: dias seguidos e calendário
- **No painel do desafio**, uma linha diz quantos dias seguidos já fizeste e um calendário mostra os dias feitos, até 60 dias para trás. Tocar num dia mostra o tempo.
- **Os dias são UTC, como o desafio.** Um DNF conta como dia feito. Antes de fazeres o de hoje, a sequência de ontem continua à vista; se falhares um dia, recomeça em 1. A partir de 60 aparece "60+".
- **O cartão "Hoje" da página inicial** mostra também os dias seguidos.
- **Com sessão iniciada**, contam os dias feitos em qualquer aparelho. Só tu os vês. Sem conta, ficam guardados neste aparelho.
- **O painel desliza por dentro** quando não cabe, e o timer fica sempre à vista no telemóvel.
- **Privacidade:** as políticas de privacidade e de cookies já o dizem.
- `scripts/test_daily_streak.js` confirma tudo isto.

### Simulador: os adversários resolvem em todas as rondas
- **Da segunda ronda em diante**, os adversários fazem os seus solves enquanto fazes os teus, como na primeira. Antes a tabela ficava parada até acabares.
- **Ao ir a outra página e voltar**, continuam de onde estavam. Enquanto estás fora, a ronda espera por ti.
- `scripts/test_sim_rivals.js` confirma tudo isto.

### Moedas e coleção
- **Ganham-se moedas por participar:** 10 por cada desafio diário e 50 por cada semana da liga, com sessão iniciada. O tempo não conta, e um DNF vale o mesmo. O que já tinhas feito também conta.
- **Página nova "Coleção"** (`#collection`), a que se chega pela conta. Mostra o saldo, como se ganham moedas e 11 itens: seis temas para o cubo virtual e cinco molduras para o perfil público. Cada um vê-se antes de o teres, e o site pergunta antes de gastar.
- **Só muda o aspeto:** nada do que era grátis passou a custar moedas. Não se compram com dinheiro, não se trocam e não há sorte à mistura.
- **Contas feitas no servidor:** o saldo é calculado a partir dos desafios e das semanas que já estavam confirmados na conta. Repetir um desafio não dá moedas duas vezes, e de duas compras ao mesmo tempo com saldo para uma só passa uma.
- **Privacidade:** a política já o diz. O saldo, a data de cada ganho e os itens vão em "Descarregar os meus dados" e são apagados com a conta.
- **Para mudar valores e preços:** estão no início de `api/_lib/coins.js`. Mudar o que se ganha muda também o que valem os dias passados.
- `scripts/test_coins.js` confirma tudo isto.

### Timer, Desafio diário e Simulador: sete correções
- **Armazenamento do navegador cheio:** o timer passa a avisar, acima do relógio, que os tempos novos não estão a ser guardados, com um botão para exportar uma cópia e outro para libertar espaço. Libertar espaço pergunta primeiro e tira só os scrambles dos tempos mais antigos: os tempos ficam, e os scrambles dos últimos 200 de cada sessão também. O aviso desaparece quando os tempos voltam a ser guardados.
- **Timer aberto em dois separadores:** os tempos feitos nos dois ficam guardados, e cada um mostra o que se faz no outro. O que se apaga num separador não volta pelo outro.
- **Simulador:** o número da tentativa, os competidores, o estado do relógio, as mensagens do fim da ronda e o texto de "Copiar resultados" aparecem no idioma escolhido.
- **Desafio diário:** se o scramble mudar antes do solve, o botão para fazer o desafio volta a aparecer.
- **Sincronização:** os tempos por fase e a marca da sessão do Desafio diário passam para os outros aparelhos, e um +2 ou DNF dado noutro aparelho já não apaga as fases.
- **Teclas 1, 2 e 3:** com o relógio a andar ou na inspeção, já não mudam a penalização do tempo anterior.
- **Tempos mesmo abaixo do minuto:** 59,996 s aparece como 1:00.00, e não como 60.00.
- `scripts/test_timer_keeps_solves.js`, `scripts/test_sync_phases.js`, `scripts/test_daily_rearm.js`, `scripts/test_sim_strings.js` e `scripts/test_time_rounding.js` confirmam tudo isto.

### Conquistas: doze marcos no timer, e até três no perfil público
- **Botão "Conquistas" por baixo dos recordes pessoais do timer:** abre a lista com as que já estão feitas e quanto falta para as outras. Funciona sem conta.
- **As doze:** 100, 1000 e 5000 solves; a primeira média de 5 em 3x3x3 abaixo de 60, 45, 30, 20, 15 e 10 segundos; OLL completo; PLL completo; solves em cinco eventos diferentes.
- **Contam com o que já está guardado.** Quem já tem os tempos vê logo as que merece, e apagar o solve que deu uma conquista tira-a da lista.
- **Aviso depois do solve**, no mesmo sítio do "Novo PB!" e nunca mais do que um por solve. A opção de não avisar dos recordes desliga também este.
- **No perfil público**, um interruptor próprio, desligado de início, deixa escolher até três para o topo da página. A página diz que não são verificadas. As outras não saem do aparelho.
- **Política de privacidade atualizada** com as conquistas que se podem mostrar no perfil.
- `scripts/test_achievements.js` confirma tudo isto.

### Painel de gestão: um agente corrige o pull request conjunto em que os testes falham
- **Botão "Pedir a um agente que corrija"** no pull request que junta várias propostas, quando os testes falham. Antes só dava para o fechar e aprovar as propostas uma a uma.
- **O agente recebe o site já com todas as alterações**, corre os testes, corrige o que falha e entrega uma proposta só com a correção.
- **Quando a aprovas**, a correção entra no mesmo pull request e os testes correm outra vez. As propostas que já tinhas aprovado ficam como estavam.
- **Um de cada vez:** enquanto um agente trata disso, ou há uma resposta dele à tua espera, o botão leva-te até lá. Cada pedido gasta uma execução do teu plano.
- `scripts/test_admin_fix_join.js` confirma tudo isto.

## 1 de janeiro de 2027

### Conta: cria um avatar em vez de pôr uma fotografia
- **Botão "Criar avatar" na conta**, ao lado de "Mudar foto": um cubo com cara, para quem não quer mostrar a sua. Escolhem-se o cubo, os olhos, a boca, o acessório e o fundo, com pré-visualização e um botão "Aleatório".
- **Aparece onde aparece a fotografia:** na barra, nos amigos, nos grupos e no perfil público. "Remover" volta às iniciais.
- **Para voltar a editar:** as peças escolhidas ficam guardadas no aparelho. Para a conta vai só a imagem, pelo mesmo caminho da fotografia.
- **Os amigos passam a ver a imagem nova:** cada amigo, pedido de amizade e grupo guardava uma cópia da imagem do dia em que se ligaram, e ficava antiga. Agora mudar ou remover a fotografia, ou o avatar, muda também essas cópias. As que já estavam antigas acertam-se na próxima mudança.
- **Privacidade:** a política de privacidade e a de cookies já dizem o que fica no aparelho.
- `scripts/test_avatar_maker.js` confirma tudo isto.

### Timer: imagem para partilhar um recorde
- **O aviso de recorde tem um botão "Partilhar":** cria uma imagem com o evento, o tempo, o recorde anterior e o scramble, ou os tempos da média, nas cores do tema e com o endereço do site.
- **No telemóvel** abre o menu de partilha. No computador, e nos browsers que não partilham ficheiros, a imagem é descarregada.
- **A imagem é feita no aparelho**, funciona sem rede, não é enviada para o site e não leva nome.
- **Com vários recordes no mesmo solve**, o primeiro aparece por inteiro e os outros numa linha cada um. Um Ao100 aparece sem a lista dos cem tempos.
- **Marcar +2 ou DNF** num recorde acabado de bater já não fecha sempre o aviso: se continuar a ser recorde, fica com o tempo certo.
- **Com o teclado**, o primeiro Tab vai para o botão, e o aviso não desaparece enquanto o foco lá estiver.
- `scripts/test_timer_pb_share.js` confirma tudo isto.

### Timer: importar um ficheiro de outra aplicação já não apaga os tempos
- **Um ficheiro que não seja uma cópia do CubingHQ nem uma exportação do csTimer é recusado**, com uma mensagem a dizê-lo, e os tempos ficam como estavam. Antes bastava ter um campo "sessions" para substituir tudo, e o timer deixava de guardar os solves seguintes.
- **Se a cópia não couber no espaço do navegador**, o timer avisa e não muda nada. Antes dizia que tinha importado.
- **As cópias do CubingHQ** continuam a ser importadas como antes.
- `scripts/test_timer_import_backup.js` confirma tudo isto.

### Timer: limpar uma sessão e voltar a importá-la do csTimer já não a apaga
- **Com a mesma conta em dois aparelhos**, os tempos importados depois de limpar a sessão ficam nos dois. Antes, a sincronização aplicava-lhes a limpeza antiga e desapareciam de ambos.
- **Cada tempo trazido para uma sessão que já existia** leva agora a data em que foi importado, e só uma limpeza posterior o apaga.
- **Os tempos que a limpeza apagou** não voltam nem aparecem repetidos, mesmo que o outro aparelho ainda não soubesse dela.
- `scripts/test_sync_reimport.js` confirma tudo isto com dois aparelhos.

### Batalhas: mudar o evento da sala muda também o scramble
- **Ao escolher outro evento**, a sala passa logo para um scramble desse evento. Antes dizia 2x2 e continuava a mostrar o scramble de 3x3, até o anfitrião carregar em "Novo scramble".
- **Os tempos já feitos** continuam guardados no evento em que foram feitos.
- **Carregar no evento em que a sala já está** não muda o scramble a ninguém.
- `scripts/test_battle_event_scramble.js` confirma tudo isto.

### Desafio diário: o +2 e o DNF passam a contar
- **Quando o relógio para**, o painel do desafio pergunta se o solve ficou certo, se foi +2 ou DNF, e só depois envia o tempo. Antes enviava-o logo, e um +2 marcado a seguir ficava só na sessão do timer.
- **O +2 e o DNF por baixo do tempo**, e as teclas 1, 2 e 3, também contam enquanto a resposta não for dada.
- **Sem resposta**, o tempo não vai para a classificação. A pergunta continua lá nesse dia, mesmo depois de recarregar a página, e fazer outro solve envia a tentativa como estiver marcada.
- **Depois de enviado**, o tempo já não muda, como antes.
- `scripts/test_daily_penalty.js` confirma tudo isto.

### Batalhas: a entrada nas salas privadas passa a ser confirmada pelo servidor
- **Ao entrar numa sala privada**, é o servidor que confirma a palavra-passe. As salas novas guardam só um resumo cifrado dela, como já acontece com as contas.
- **Quem joga não nota diferença:** uma palavra-passe errada continua a mostrar o aviso na janela, e uma falha de outro tipo tem a sua própria mensagem.
- `scripts/test_battle_private_rooms.js` confirma tudo isto.

### Ligações diretas com os dados de sites bloqueados
- **Quem bloqueia cookies e dados de sites no browser** passa a abrir por inteiro a página que pediu. Até aqui, o site parava a meio do arranque: `#trainers` aparecia vazia e `#algorithms` sem os algoritmos.
- **O volume e o silêncio do Simulador** funcionam nesse caso durante a visita, mas não ficam guardados.
- `scripts/test_storage_blocked.js` abre cada página com o armazenamento bloqueado e com ele a funcionar.

### Simulação: recarregar a página já não a perde
- **Recarregar a página a meio de uma ronda** traz a simulação de volta, com os teus tempos, os adversários e o aviso "Simulação restaurada!". Antes, a tabela dos adversários ficava vazia e a ronda guardada era apagada.
- **Os adversários continuam a resolver** depois de a página voltar. Recomeçam no ponto em que estavam quando enviaste o último tempo.
- **O objetivo e a origem dos adversários** ficam como estavam: os inventados continuam identificados como simulados.
- **Sem mudanças:** ao fim de mais de cinco minutos sem atividade, a simulação não é reposta.
- `scripts/test_sim_restore.js` confirma tudo isto.

### Simulador: acabar antes dos outros já não dá o primeiro lugar
- **Quando acabas a ronda**, os adversários que ainda estavam a meio fazem logo os solves que lhes faltam, e a classificação conta com as médias de todos. Antes contavam como DNF, e quem não fizesse pausas ficava sempre em primeiro.
- **O lugar, a passagem à ronda seguinte e o histórico** passam a estar certos em todas as rondas. As simulações que já estão no histórico ficam como estavam.
- `scripts/test_sim_finish_first.js` confirma tudo isto.

### Painel de gestão: juntar todas as propostas num só pull request
- **Botão "Juntar todas num só pull request" nas Alterações**, quando há duas ou mais propostas à tua espera. Aprovas todas de uma vez, os testes correm com tudo junto e fazes um só merge.
- **Antes de juntar**, o painel mostra quais são e avisa se alguma mexe em partes sensíveis ou trata de um bug privado.
- **Uma que mexa nas mesmas linhas que outra** fica à tua espera, com o motivo. As restantes seguem.
- **Se fechares esse pull request sem merge**, as propostas voltam a ficar à tua espera: podes juntá-las outra vez ou aprová-las uma a uma, por exemplo para descobrir qual faz falhar os testes.
- **Os pull requests que já estavam abertos** continuam como estão.
- `scripts/test_admin_join_all.js` confirma tudo isto.

### Painel de gestão: corrigir todos os bugs de uma vez
- **Botão "Corrigir todos" nos Bugs:** mostra os bugs por corrigir e entrega-os todos a um só agente. Os que já têm um agente ou um pull request não entram.
- **Uma só proposta para todos:** aprovas uma vez, abre um pull request e fazes um merge. Quando a alteração fica publicada, os bugs passam todos a corrigidos.
- **Os que o agente não conseguir corrigir** voltam à lista com o motivo, sem atrasarem os outros. A proposta diz quais são.
- **Se parares o agente ou rejeitares a proposta**, cada bug volta ao estado em que estava.
- **São 20 de cada vez**, os mais graves primeiro, para a proposta se conseguir ler. Com mais do que isso, podes lançar outro agente para os que faltam.
- `scripts/test_admin_fix_all.js` confirma tudo isto.

### Batalhas: as salas passam a ser geridas pelo servidor
- **Entrar, sair, enviar um tempo, mudar de evento, pedir outro scramble e escrever no chat** são agora ações com regras próprias no servidor, que confirma quem faz cada pedido e guarda só os dados de que precisa.
- **Quem joga não nota diferença:** criar uma sala continua a pedir conta, e entrar, resolver e conversar continua aberto a convidados.
- **Quando o anfitrião sai**, é o servidor que passa a sala a outro jogador e que a fecha depois de sair o último.
- **Convidados:** o identificador guardado no aparelho é renovado na primeira visita. Quem estiver a meio de uma batalha nesse momento tem de recarregar a página e voltar a entrar na sala.
- `scripts/test_battle_actions.js` confirma tudo isto.

### Perfil WCA: ver e procurar qualquer competidor
- **O endereço diz de quem é o perfil:** `#stats/2023CARV02`. Trocar o ID mostra outro competidor, e a ligação pode ser partilhada com quem não tem conta. `#stats` sozinho continua a abrir o teu perfil e completa o endereço com o teu ID.
- **Pesquisa no topo da página**, por nome ou WCA ID, em toda a base de dados da WCA. Com vários resultados aparece uma lista para escolher; com um só, abre logo.
- **No perfil de outra pessoa** não aparecem os botões "Logout" e "Desligar conta WCA", e há um botão "O meu perfil" para voltar ao teu.
- **Ver outro competidor não mexe no Simulador** nem no nome usado nas batalhas.
- **Mensagens próprias** para um ID que não existe, um nome sem resultados e a WCA sem responder.
- **Competidores mais antigos:** as modalidades que já acabaram aparecem com o nome, e um rank que a WCA não dá aparece como "—".
- `scripts/test_stats_profile.js` confirma tudo isto.

### Progresso dos algoritmos guardado na conta
- **Com sessão iniciada**, os casos marcados como "Sei" ou "A aprender" passam a ir para a conta, como os tempos, e aparecem nos outros aparelhos. Sem sessão, nada sai do aparelho.
- **Se o mesmo caso for marcado em dois aparelhos**, ganha a marcação mais recente. As marcações antigas, que não tinham data, juntam-se todas; se duas não coincidirem, fica a mais avançada.
- **"Repor progresso"** também passa para os outros aparelhos e não é desfeito por eles. Com sessão iniciada, a pergunta de confirmação avisa disso.
- **Por baixo da barra de progresso** lê-se onde as marcações estão guardadas: só no aparelho, no aparelho e na conta, ou à espera de chegar à conta.
- **Os tempos de treino de cada caso** continuam só no aparelho.
- **Poucas escritas:** só há envio quando uma marcação muda, e várias seguidas vão juntas.
- **Privacidade:** a política de privacidade já o diz. As marcações vão em "Descarregar os meus dados" e são apagadas com a conta.
- `scripts/test_sync_algs.js` confirma tudo isto com dois aparelhos.

### Guias: cada recomendação abre logo o treino certo
- **No guia de treino**, a ligação do metrónomo de look-ahead abre o metrónomo. Antes abria a lista de todos os treinos.
- **No guia de finger tricks**, a ligação dos algoritmos em câmara lenta abre os sets de algoritmos.
- **Bloco novo no fim do guia de treino**, "Train this now", com três ligações: dividir o solve no timer, o metrónomo e o treino de hoje.
- `scripts/test_guide_trainer_links.js` confirma que cada ligação corresponde a um treino que existe.

### Painel de gestão: o Caça-bugs pode analisar o site todo
- **Ao lançar o Caça-bugs**, a lista das áreas tem agora "Todo o site", como já acontecia com o Explorador. Também dá para escolher "Todo o site" como área habitual de um agente teu que procure bugs.
- **Como trabalha:** passa primeiro por todas as áreas e depois vai a fundo no que tiver mais sinais de estar avariado. Vê cada parte menos a fundo do que quando analisa só uma, e continua a trazer apenas os bugs que consegue provar.
- **Cada bug fica na área a que pertence**, e não em "Todo o site". Se o agente não disser qual é, o painel descobre-a pelos ficheiros do bug.
- **A escolha automática não muda:** continua a ir à área que está há mais tempo por ver.
- **Um agente que procure bugs e ideias ao mesmo tempo** continua a ver uma área de cada vez.
- `scripts/test_admin_bugs_whole.js` confirma tudo isto.

### Painel de gestão: em que páginas estão e quais são as mais visitadas
- **No ecrã "Site", por baixo do globo**, há dois quadros novos. "Onde estão agora" diz quantas pessoas estão em cada página neste momento e atualiza-se de 5 em 5 segundos. "Páginas mais visitadas" soma as visitas de hoje, dos últimos 7 dias ou dos últimos 30.
- **A página inicial conta por partes:** notícias, recordes, treinos, cubo virtual e as outras aparecem cada uma com o seu nome.
- **Como conta:** uma visita é uma página que esteve aberta e à vista pelo menos segundo e meio. Voltar de outro separador não conta outra vez; recarregar a página conta. Os números começam do zero no dia em que isto fica publicado. Os dias mudam à meia-noite UTC.
- **Privacidade:** com cada página aberta fica agora também guardado que página é, e só enquanto está aberta. As visitas são só um total por página e por dia, sem nada sobre quem as fez, e são apagadas ao fim de cerca de 30 dias. A política de privacidade foi atualizada.
- **Ficheiros:** `api/_lib/visits.js` tem a lista das páginas e os nomes. Uma página nova do site tem de entrar lá, e `scripts/test_visits.js` avisa se faltar.

### Guias: a mesma barra e o mesmo aspeto do resto do site
- **A barra de cima passa a ser a do site** em todos os guias e páginas de algoritmos: logótipo, menus Treinar, Competir e Dados, conta, idioma e tema. Antes tinham uma barra só com quatro ligações.
- **No telemóvel** aparece a barra de baixo, com os mesmos separadores e o botão "Mais".
- **A página dos guias** tem o título ao centro, como as notícias e as competições.
- **Idioma:** a barra e o rodapé aparecem no idioma escolhido. O texto dos guias continua em inglês.
- **Conta:** o botão da conta (`nav-session.js`) passa a funcionar também em páginas dentro de pastas.
- `scripts/test_guides_layout.js` confirma que a barra destas páginas é igual à da página inicial.

### Painel de gestão: imagens e ficheiros no pedido a um agente
- **Ao lançar um agente**, há um botão novo por baixo da caixa do pedido, "Anexar imagens ou ficheiros". Também dá para colar uma imagem na caixa ou arrastar ficheiros para o formulário.
- **Limites:** até 6 ficheiros, com 3 MB cada e 12 MB no total. Se um não couber, o painel diz qual e porquê. Cada um pode ser tirado antes de enviar.
- **O agente recebe-os** na pasta de trabalho, antes de começar. Continua a tê-los se a execução retomar noutra sessão ou se a proposta for pedida outra vez.
- **Na página da execução**, os anexos aparecem nos detalhes e podem ser abertos.
- **Privacidade:** ficam guardados no painel, só para o dono e para o agente dessa execução. Não vão para o GitHub, a não ser que o pedido seja pô-los no site.
- `scripts/test_admin_attachments.js` confirma tudo isto.

### Painel de gestão: quem está no site agora, com um globo
- **No ecrã "Site"**, um cartão novo diz quantas pessoas estão no site neste momento e em que países. Ao lado, um globo mostra onde estão. Atualiza-se sozinho de 5 em 5 segundos.
- **O globo roda devagar.** Pode ser arrastado, e carregar num país da lista vira-o para lá e deixa-o parado. Quem pediu menos movimento no computador vê-o sempre parado.
- **No Início**, o número "No site agora" fica no lugar de "Site". Se alguma parte do site não responder, volta a aparecer o aviso do problema.
- **Como conta:** cada página aberta e à vista avisa o servidor uma vez por minuto, e outra vez quando deixa de estar à vista. Uma página que desapareça sem avisar deixa de contar ao fim de dois minutos e meio. Duas páginas à vista ao mesmo tempo contam como duas pessoas.
- **Privacidade:** fica guardado um número ao acaso, diferente em cada visita, a hora e o país. Não fica o endereço IP, a conta nem a página, e nada é guardado no aparelho. A política de privacidade já o diz.
- **Ficheiros:** `presence.js` nas páginas, `api/_lib/online.js` no servidor, `admin/online.js` no painel. O mapa (`admin/world.json`) vem da Natural Earth, que é de domínio público.
- `scripts/test_presence.js` confirma tudo isto.

### O site abre mais depressa a partir da segunda visita
- **O que mudou:** os scripts e os estilos que o browser já tem passam a abrir logo, sem perguntar ao servidor se mudaram. Na página inicial eram cerca de cem perguntas em cada visita, e agora são três ou quatro pedidos.
- **Nota-se mais em redes lentas:** numa experiência local com 400 ms de espera por resposta, a página inicial começou a aparecer em 0,6 segundos em vez de 1,15. A primeira visita de todas fica igual.
- **As atualizações continuam a chegar logo:** a página vem sempre do servidor, e cada ficheiro que muda tem um endereço novo. Notícias, recordes e contas continuam a vir da rede.
- **Segurança:** um ficheiro só fica guardado se o conteúdo corresponder ao seu endereço, para um deploy a meio não deixar ninguém com o ficheiro errado. `scripts/test_sw_stamped.js` confirma tudo isto.

### Página About: o site diz que é feito com IA
- **Secção nova, "It's vibecoded, so what? Still helpful."**, a seguir a "Who builds it". Diz que o site é feito com muita ajuda de IA, que tem testes automáticos e que o código é público.

### Painel de gestão: os agentes esperam pelo limite do Claude e continuam sozinhos
- **Quando a utilização do plano acaba**, os agentes deixam de falhar: ficam "Pendentes", com a hora a que retomam. O que já fizeram fica guardado: ficheiros mudados, relatório, provas e notas.
- **Quando o limite volta**, o servidor acorda-os logo a seguir, mesmo com o painel fechado. Cada um continua numa sessão nova do Claude, a partir do ponto em que estava. Um agente lançado sem haver utilização também fica à espera, em vez de dar erro.
- **Se o Claude não disser a que horas volta**, o painel tenta outra vez daí a 5, 10, 20 e depois de 30 em 30 minutos.
- **Botão "Retomar já"** nos pendentes e nos que deixaram de dar notícias. Uma sessão antiga que volte a aparecer é mandada parar, para não haver duas a fazer o mesmo.
- **Até 10 agentes ao mesmo tempo**, em vez de 4. O "Em direto" mostra-os todos no computador, e no telemóvel passa-se de um para o outro.
- **Como funciona:** `.claude/settings.json` avisa o painel quando uma sessão para por causa do limite, e `api/admin/wake.js` recebe da fila da Vercel o aviso de que já passou a hora. Se a fila falhar, o painel aberto e a tarefa diária fazem o mesmo.
- `scripts/test_admin_waiting.js` confirma tudo isto.

### Página inicial: cartão "Hoje" para quem já tem tempos
- **No topo da página inicial**, só para quem tem tempos guardados neste aparelho, com ou sem conta. Quem chega pela primeira vez vê a página como estava.
- **Última sessão:** a prova e a média, igual à do timer, e o botão Continuar, que abre o timer nessa sessão. A sessão do desafio diário só conta se não houver outra.
- **Desafio diário:** por fazer ou, depois de feito neste aparelho, o tempo e a ligação para a classificação.
- **Treino de hoje:** por fazer ou os minutos já feitos, e a ligação para o plano.
- **Nada salta:** o espaço do cartão é reservado antes de a página aparecer, e os tempos só são lidos depois. Nada é enviado.
- `scripts/test_home_today.js` confirma tudo isto.

### Treinos em polaco: a primeira parte
- **Quem usa o site em polaco** já vê nessa língua a lista de treinos, com os títulos e as descrições de todos, e os três treinos de "A tua evolução": diagnóstico semanal, treino de hoje e quando é que lá chego.
- **Ainda em inglês:** o interior dos outros treinos. Vão sendo traduzidos um ficheiro de cada vez, e a lista do que falta está em `scripts/test_trainers_i18n.js`.
- **Só quem escolhe polaco descarrega estes textos:** estão num ficheiro à parte, `tr-pl.js`.
- **Teste novo:** `scripts/test_trainers_i18n.js` falha se um idioma do site não existir nos treinos ou se faltar um texto no que já foi traduzido. O `docs/translating.md` explica como continuar.

### Simulação: comparar com os tempos do timer
- **No fim da ronda** aparece uma frase com a diferença: "Fizeste 18.90. No timer, a tua média recente é 16.45: mais 2.45 s aqui." Diz o facto, sem nota nem avaliação.
- **A média recente** é a dos últimos 50 tempos da mesma prova no timer, sem contar os DNF. São precisos pelo menos cinco; com menos, o site diz quantos faltam. Fica guardada com a ronda, para a comparação não mudar depois.
- **Em "As tuas simulações"**, cada ronda mostra a diferença e abre para se verem os tempos, com +2 e DNF. As simulações antigas também abrem, e são comparadas com o que o timer tinha nessa altura.
- **Com três rondas ou mais da mesma prova**, as diferenças aparecem seguidas, da mais antiga para a mais recente.
- Uma ronda com média DNF não mostra diferença. FMC e Multi-BLD também não, porque não são tempos.
- **Previsão de pódio:** a média habitual passa a vir dos tempos do timer mesmo que ele ainda não tenha sido aberto nessa visita.
- Nada é enviado: tudo isto fica no aparelho. `scripts/test_sim_compare.js` confirma as contas.

### Ensaiar a competição a que vais
- **Em Dia de competição**, o botão "Simular esta competição" abre o Simulador com o WCA ID e a competição já preenchidos e procurados. Já não é preciso saber o ID da competição.
- **No Simulador**, quem tem uma competição guardada no aparelho vê um atalho com o nome dela, que faz o mesmo.
- **Nada começa sozinho:** escolhe-se a prova e a ronda e carrega-se em iniciar, como antes. Com uma simulação a meio, o site pergunta primeiro se a pode deixar.
- `scripts/test_sim_from_compday.js` confirma tudo isto.

### Painel de gestão: procurar ideias no site todo
- **Ao lançar um agente que procura ideias** já se pode escolher "Todo o site" em vez de uma só área. Também dá para criar um agente que trabalhe sempre assim.
- **O que muda no trabalho dele:** dá uma volta por todas as áreas, vê a fundo as três ou quatro zonas onde uma melhoria faz mais diferença e procura o que liga umas às outras. Cada ideia vem com a sua área, ou com "Todo o site" se atravessar várias.
- **Nas Ideias**, "Todo o site" passa a ser uma das áreas, para filtrar e para registar uma ideia à mão.
- Uma volta ao site todo não conta como ter analisado cada área, por isso a escolha automática continua como estava.
- Quem procura bugs continua numa área de cada vez, porque cada bug tem de ser provado.

### Painel de gestão: as contas criadas no site
- **Ecrã novo, Contas:** quantas há, quantas são novas nos últimos 30 dias, quantas têm a WCA ligada e quantas ainda não confirmaram o email, com um gráfico das contas novas por dia.
- **A lista**, das mais recentes para as mais antigas: o nome escolhido, quando a conta foi criada, a última entrada, se tem a WCA ligada e se falta confirmar o email. Procura-se por nome e filtra-se.
- **Sem dados sensíveis:** o email, a password, a fotografia, o WCA ID, os amigos, os tempos e o identificador da conta nunca saem do servidor. Os agentes não recebem a lista.
- **Quem não escolheu um nome** aparece como "Sem nome escolhido", e nunca com o início do email.
- No Início, o número de contas leva a este ecrã.
- `scripts/test_admin_accounts.js` confirma tudo isto.

### Contas: já se pode mudar o nome a mostrar
- **Onde:** na conta, por baixo do email, em "Mudar nome". É para contas feitas com email.
- **Muda em todo o lado de uma vez:** perfil público, amigos, pedidos, grupos, clubes, ligas e desafio diário, também nos dias e semanas já passados. Se a gravação falhar, não muda em lado nenhum.
- **Nos outros aparelhos** com a sessão aberta, o nome novo chega quando se abre a página inicial.
- **Nomes recusados:** insultos, endereços de email, números de telefone, links e mais de 40 caracteres. Apelidos como Fagundes, Dickson ou Yamashita são aceites, mesmo tendo lá dentro uma palavra da lista. São dez mudanças por hora, no máximo.
- **O que fica com o nome antigo:** o histórico de Cube Fights e a lista de bloqueados de quem bloqueou a pessoa.
- Uma sessão de antes de uma mudança de palavra-passe não serve para mudar o nome. `scripts/test_display_names.js` confirma tudo isto.

### Contas: o nome a mostrar já não vem do email
- **Conta nova sem nome:** passa a chamar-se "Cuber". Antes ficava com o início do endereço de email, sem aviso, e esse nome aparecia nos rankings, no perfil e aos amigos.
- **Contas que já tinham um nome desses:** aparecem como "Cuber" no desafio diário, nas ligas, no perfil público, nos amigos, nos grupos, nos clubes, nos duelos e nas salas de Battle. Vale também para os dias e as semanas já passados e para quem tem a sessão aberta desde antes.
- **Como se reconhece:** é o início do endereço, com maiúsculas ou minúsculas, ou tem um @. Quem já tinha conta e escolheu um nome igual ao início do seu endereço também passa a "Cuber". Numa conta nova, o nome escrito pela pessoa fica, mesmo que seja igual.
- **Endereço do perfil público:** quem não tem nome já não recebe uma sugestão tirada dele.
- **O que fica:** o histórico de Cube Fights guarda o nome do adversário sem dizer de que conta é, por isso os duelos antigos continuam com o nome que tinham. Só os dois jogadores os veem.
- Nada é reescrito na base de dados: os nomes são confirmados quando são lidos. `scripts/test_display_names.js` lê tudo o que os outros podem ver e confirma que não há lá nada do endereço.

### Painel de gestão: estatísticas do AdSense e do Search Console
- **Ecrã novo, Estatísticas:** dos últimos 7, 28 ou 90 dias, sempre ao lado do mesmo número de dias antes. No telemóvel vê-se um serviço de cada vez.
- **AdSense:** ganhos de hoje, do mês e do período, RPM, o que está por pagar, o estado do site, os avisos da conta, e o que ganham as páginas, os países e os aparelhos.
- **Search Console:** cliques, impressões, CTR e posição média, o que as pessoas pesquisaram, as páginas que apareceram, os países, os aparelhos e o sitemap. Vai até ao último dia que a Google já fechou, dois ou três dias atrás.
- **Para ligar:** nas Definições, em "Ligação à Google", estão os quatro passos. Precisa de duas variáveis novas na Vercel, GOOGLE_ADMIN_CLIENT_ID e GOOGLE_ADMIN_CLIENT_SECRET, e depois é carregar em "Ligar à Google" uma vez.
- **Só de leitura:** o painel não pode mudar nada nas contas da Google, e os agentes nunca recebem estes dados. Desliga-se no mesmo sítio.
- **Se um dos dois falhar**, o ecrã diz porquê e mostra o outro na mesma.
- `scripts/test_admin_google.js` confirma tudo isto com uma Google falsa.

## 31 de dezembro de 2026

### Timer: os tempos que fazem cada média
- **Tocar numa média abre a lista dos tempos dela:** a atual, a melhor da sessão e o recorde pessoal, com os scrambles, a data e a sessão. Os tempos que não contam vêm entre parênteses, como nas competições.
- **Botão Copiar:** põe a média, a data, os tempos e os scrambles em texto. Até lá, nada sai do aparelho.
- **Vale também para médias com DNF e para a Mean-3** do 6x6, do 7x7 e do Clock, onde contam os três tempos. `scripts/test_timer_average.js` confirma que os tempos mostrados dão sempre o número da tabela.

### Timer: ficha de cada tempo
- **Tocar num tempo da lista abre a ficha dele:** tempo, data, scramble completo com o botão Copiar, fases (quando existem), penalização, comentário e Apagar. No telemóvel abre dentro do painel da lista.
- **Comentários:** os que vieram do csTimer passam a ver-se, e podes escrever os teus, até 200 caracteres. Ficam no aparelho e, com sessão iniciada, na conta. Não entram no perfil público.
- **Corrigir um tempo** faz-se na ficha, escrevendo 12.34 ou 1:02.34. A caixa que pedia centésimos desapareceu.
- **Com o teclado:** Enter no tempo abre a ficha e Escape volta à lista. **Num ecrã tátil**, o × de cada linha passa a estar sempre visível.
- `scripts/test_timer_solve_card.js` confirma tudo isto.

### Timer: gráfico da sessão e ligação ao diagnóstico da semana
- **Gráfico da sessão:** um painel que se abre por baixo das estatísticas, com cada tempo num ponto e a linha do Ao12. No telemóvel está na lista de tempos, por baixo dos números.
- **Os DNF** aparecem marcados por baixo do gráfico e não contam para a escala. Com menos de 12 tempos aparece uma frase a dizer quantos faltam.
- **Sessões longas:** acima de 120 tempos, cada ponto junta vários, e só se desenha com o painel aberto.
- **Ver o diagnóstico da semana:** em 3x3, uma ligação por baixo do gráfico abre logo o diagnóstico semanal dos Treinos. O endereço `#trainers/week` também funciona sozinho.

### Timer: inspeção com as regras da WCA
- **Três escolhas em Inspeção:** "Desligado", "WCA (15 s)" e "Rigorosa (15 s)".
- **Regras da WCA:** passados os 15 segundos o ecrã mostra "+2", e começar nessa altura regista o tempo já com a penalização. Aos 17 segundos é DNF.
- **Quem já tinha a inspeção ligada** fica com a rigorosa, que dá DNF aos 15 segundos, até escolher a outra.
- **O estado do timer** diz "DNF" em vez de "DNF (+2)", que misturava duas penalizações diferentes.

### Painel de gestão: vários agentes ao mesmo tempo, sem conflitos para resolver
- **A causa:** os agentes não chocavam no que faziam. Chocavam nas linhas em que todas as alterações mexem: os números de versão (`?v=`) nas páginas, o topo deste ficheiro e a lista de testes do `package.json`. Bastava uma entrar para as outras ficarem bloqueadas.
- **O painel junta sozinho:** ao abrir um pull request e logo depois de cada merge, põe o que há de novo em main nos outros pull requests abertos nele. Escreve outra vez as versões, guarda as novidades de todos e soma os testes, os textos e os estilos novos. Os testes correm outra vez sobre o resultado.
- **O que não encaixa volta ao agente:** quando duas alterações mexem mesmo nas mesmas linhas, ou quando juntas deixam de passar nos testes, o painel pede-a outra vez ao agente, uma vez, e avisa. A proposta nova continua a precisar da tua aprovação.
- **Um agente novo sabe o que os outros têm em curso**, para não fazer o mesmo nem mexer no que não precisa.
- **As Alterações atualizam-se sozinhas** enquanto houver testes a correr ou alguma coisa a juntar.
- **O merge continua a ser só teu**, com password e com os testes a passar.

### Painel de gestão: tudo à vista, e pronto para trabalhar no telemóvel
- **Agentes sem scroll:** os que estão a trabalhar e a lista de todos os teus agentes cabem na janela, lado a lado. O que não cabe desliza dentro do próprio cartão, e não a página toda.
- **De um agente para outro:** dentro de uma execução há um botão para cada um dos outros que estão a trabalhar.
- **Início:** números, agentes, o que precisa de ti, gráfico e notícias na mesma janela. Numa janela baixa, o gráfico e as notícias passam para baixo.
- **Sem ninguém a trabalhar** aparecem as últimas execuções.
- **No telemóvel:** cada agente fica a um toque, "Em direto" e "Equipa" separam quem trabalha de quem podes lançar, há sempre um botão para voltar, e as decisões (aprovar, rejeitar, fazer o merge) ficam fixas em baixo enquanto lês. Tocar no separador já aberto atualiza o ecrã.
- **Ícone próprio:** o cubo dentro de um escudo verde, com o nome "CHQ Admin". Adicionado ao ecrã principal do telemóvel, o painel abre como uma aplicação separada da do site.
- **Iniciar sessão a partir do painel:** quem não tem sessão vai ao site, entra, e volta sozinho ao painel.
- `scripts/admin_icons.js` faz os ícones a partir de `admin/icons/logo.svg`.

### Timer: anular depois de apagar um tempo
- **Apagar um tempo já não é definitivo:** durante 7 segundos aparece uma faixa "Tempo apagado: 12.34" com o botão Anular. Vale para o ×, o botão Apagar, o caixote da lista, o Backspace e o Ctrl+Z, sem perguntas de confirmação.
- **Anular devolve o tempo ao mesmo lugar**, com o scramble, a penalização e as médias de antes, mesmo que a conta já tenha sincronizado entretanto.
- **No telemóvel** a faixa aparece por cima da lista de tempos. **Com o teclado**, o primeiro Tab depois de apagar vai direto ao botão. `scripts/test_timer_undo.js` confirma tudo isto.

### Média de 3 certa no 6x6, no 7x7 e no Clock
- **Corrigido:** Mean-3 usava os últimos cinco tempos. Agora usa os três últimos e aparece logo ao terceiro, nas estatísticas e nos recordes pessoais.
- **O nome também:** no telemóvel e no aviso de recorde novo, estas provas diziam "Ao5" e passam a dizer "Mean-3".

### Painel de gestão: desenho novo, agentes em direto e alterações aprovadas por ti
- **Desenho novo em todos os ecrãs:** menu ao lado no computador e em baixo no telemóvel, cartões, números e gráficos, com tema claro e escuro.
- **Início:** contas, desafio diário, bugs, o que está à tua espera, se o site responde, as últimas notícias e os agentes que estão a trabalhar.
- **Vários agentes:** vêm três feitos (Caça-bugs, Explorador e Construtor) e podes criar os teus, com nome, cor, missão e área. Trabalham até quatro ao mesmo tempo.
- **Em direto:** vês o que cada agente diz, o terminal dele e a última imagem do browser que abriu. É uma sequência de imagens, não um vídeo, e atualiza-se sozinha de 5 em 5 segundos.
- **Alterações:** de um bug, de uma ideia ou de um pedido teu, um agente prepara e testa uma proposta. Lês o que muda, linha a linha, e aprovas, pedes diferente ou rejeitas. Os ficheiros sensíveis aparecem marcados e pedem confirmação.
- **Pull request e merge no painel:** ao aprovares, o painel abre o pull request. O merge pede a password e só se faz com os testes passados e sem conflitos. Depois o painel segue a publicação, confirma que o site responde e deixa-te desfazer.
- **O agente nunca escreve no GitHub.** Quem escreve é o servidor do painel, depois de aprovares. O agente não recebe o token, não pode mexer nos testes automáticos do GitHub nem nos dados gerados, e uma proposta com um segredo ou um email é recusada.
- **Site:** se as páginas principais respondem, os erros que os visitantes encontraram, os problemas que comunicaram e as mensagens de contacto.
- **Notícias:** o sino junta o que aconteceu, e com o painel aberto aparece um aviso no canto.
- **Falta um passo:** criar o token do GitHub e guardá-lo na Vercel como `GITHUB_ADMIN_TOKEN`. As Definições têm a ligação e os passos. Sem ele, o resto do painel funciona na mesma.
- **As instruções para mudar o site** estão em `docs/agente-construtor.md`. Os testes novos usam um GitHub a fingir: não abrem pull requests reais.

### Painel de gestão: um agente que procura bugs e ideias
- **Corre na tua subscrição do Claude:** conta para os limites do plano, como uma conversa. Não usa chave nem créditos da API.
- **Execuções:** escolhes o que procurar e a área do site, vês antes o que vai ser enviado e segues o que o agente vai dizendo. Só duas correm ao mesmo tempo, e há uma ligação para a conversa no Claude.
- **Parar:** acaba a execução no painel e guarda o que já lá estava. O agente dá por isso no passo seguinte; para o parar logo, é na conversa. Nas Definições há uma pausa que para tudo.
- **Bugs:** só entram os que trazem os passos e uma prova; o resto fica como suspeita. Podes confirmar, recusar, juntar repetidos, mudar a gravidade, deixar notas e registar os teus. Os de segurança e privacidade ficam marcados como privados e nunca passam pelo GitHub, que é público.
- **Ideias:** por prioridade, em colunas que se arrastam no computador. Rejeitar pede o motivo, que o agente recebe para não a propor outra vez.
- **Nada se repete:** entregar o mesmo relatório várias vezes dá sempre o mesmo resultado, e um bug corrigido que volte a aparecer fica assinalado.
- **Dados dos visitantes:** os reports não seguem para o agente enquanto não o ligares. Quando seguem, vão sem emails, telefones, perfis nem endereços.
- **Ainda não funciona sozinho:** falta criar a tarefa no Claude e guardar `SCOUT_URL` e `SCOUT_TOKEN` na Vercel. Os passos estão nas Definições do painel.
- **As instruções do agente** estão em `docs/agente-scout.md`, e `scripts/scout.js` é o programa com que ele entrega o trabalho. Os testes novos usam um Claude a fingir: não fazem pedidos reais nem gastam o plano.

### Guias assinados
- **Autor e data em todos os guias e páginas de algoritmos**, com ligação para "Who builds it" na página Sobre, que passa a dizer quem faz o site.
- **A mesma informação para os motores de busca** (dados estruturados de artigo). `scripts/test_learn_pages.js` confirma que coincide com o que se lê na página.

### Painel de gestão: entrada
- **`/admin/`** é uma página nova, só para quem gere o site. Pede a conta do CubingHQ e uma password só do painel, e a sessão termina ao fim de 8 horas ou de 60 minutos sem uso.
- **Cinco passwords erradas** fecham a entrada durante 15 minutos. Mudar a password termina todas as sessões.
- **Registo de atividade** com as entradas, as recusas e as saídas dos últimos 180 dias, e um botão para terminar todas as sessões.
- **Sem configuração, ninguém entra:** a página diz que variáveis faltam na Vercel e o que pôr em cada uma.

### Testes automáticos
- **Cada pull request** corre agora todos os testes no GitHub, tal como cada publicação em `main`.
- **Testes novos** para o painel: quem entra, todas as ações sem sessão ou vindas de outro site, e a página. `npm run test:admin-e2e` percorre-o num browser.

### Três guias novos
- **Como treinar** (`/guides/how-to-practise-speedcubing.html`): um teste de dez minutos que mostra se perdes tempo a rodar ou a procurar peças, o que treinar em cada nível, uma sessão de 45 minutos e quantos solves são precisos para uma média querer dizer alguma coisa.
- **Finger tricks** (`/guides/finger-tricks.html`): que dedo faz cada movimento, as sequências a repetir até o cubo voltar a ficar resolvido, e a contagem do que os 78 algoritmos de OLL e PLL pedem às mãos.
- **Cuidar do cubo** (`/guides/speedcube-maintenance.html`): tensão, limpeza, lubrificante e como reconhecer um cubo mal montado, que não se consegue resolver.
- **Números verificados:** as contagens são feitas sobre os algoritmos do site, e `scripts/test_learn_pages.js` confirma-as.

### Previsão de pódio mais certa
- **Provas às cegas:** o teu recorde compara-se com os recordes dos outros. Sem recorde, conta o melhor de três que podes esperar do cronómetro, com os DNF.
- **Quem só tem single** deixa de contar como último: a média é calculada a partir do single e aparece com "≈".
- **A média que escreves fica guardada** no aparelho, por prova. Apaga-a para voltar à automática.
- **Avisos certos** quando não estás inscrito, quando o lugar é quase certo e quando a competição só tem FMC ou Multi-Blind.

### Previsão de pódio na hora
- **Corrigido:** a previsão ficava presa em "A perguntar à WCA…" e nunca aparecia.
- **A última competição abre logo**, guardada no aparelho, e os inscritos atualizam-se por trás. A data dos inscritos aparece na página.
- **A primeira vez também espera menos:** com o teu WCA ID já conhecido, a lista de competições aparece sozinha e a mais próxima é pedida à WCA antes de carregares nela. O dia de competição ganha o mesmo.
- **O resultado acompanha o que escreves** na tua média, sem sair da caixa.
- **Contas exatas** em vez de 4000 finais tiradas à sorte: mais rápido, e o mesmo resultado sempre que voltas.

## 30 de dezembro de 2026

### Páginas próprias para o tutorial e os algoritmos
- **Tutorial com endereço próprio:** `/guides/how-to-solve-a-rubiks-cube.html`, com texto novo, o antes e o depois de cada passo e o que fazer quando corre mal. O tutorial 3D continua na aplicação.
- **Algoritmos do 3x3 explicados:** `/algorithms/`, com páginas para F2L (41 casos), OLL (57), PLL (21) e 2-look (16). Cada caso tem desenho e algoritmo. No OLL e no PLL tem também a probabilidade e o que o distingue dos parecidos.
- **Tudo verificado no modelo do cubo:** `scripts/build_learn_pages.js` escreve as páginas e `scripts/test_learn_pages.js` confirma os algoritmos, as probabilidades e o que cada nota diz.
- **Correção no guia de OLL e PLL:** o 2-look são 16 algoritmos, não "cerca de dez".

### Novo endereço
- **O CubingHQ passa a ser `thecubinghq.com`.** Quem abre `cubinghq.online` vai para a mesma página no endereço novo.
- **Os teus dados vêm contigo:** o browser guarda os tempos, os algoritmos e as definições por endereço. Se tens alguma coisa guardada no antigo, um botão copia tudo para o novo, sem passar por nenhum servidor e sem apagar nada. Fazer duas vezes não duplica tempos.
- **Noutro aparelho ou na app instalada:** podes guardar os dados num ficheiro e abri-lo em `thecubinghq.com/move.html`.

### Preparar o site para o Google AdSense
- **Um só endereço:** o canonical, o sitemap e o RSS usam o mesmo endereço, `www.thecubinghq.com`, que é para onde o domínio redireciona.
- **Código de anúncios só onde há texto para ler:** página inicial, Sobre e guias. Sai do cronómetro, do contacto e das páginas legais.
- **Guias no menu principal**, no computador e no telemóvel.
- **Políticas sem contradições:** privacidade, cookies, termos, Sobre e o aviso de cookies dizem o mesmo sobre a publicidade. Como o aviso mudou, a escolha de cookies é pedida outra vez.
- **Nada por acabar à vista:** o curso de algoritmos em manutenção sai da lista de treinos (o progresso continua guardado), o plano Premium sai da página e a política de reembolsos deixa de estar publicada, porque nada se vende.
- **Ficheiros internos fora do site:** `docs/`, `fin2/`, `navshots/`, `CHANGELOG.md` e `CONTRIBUTING.md` deixam de ser publicados.

## 26 de dezembro de 2026

### Treinos
- **Curso de algoritmos em manutenção:** escolher o algoritmo certo pela notação não ensina, porque um algoritmo sabe-se pela memória muscular. O curso fica fechado enquanto é repensado. O progresso (XP, dias seguidos, casos) continua guardado, e os outros treinos não mudam.
- **Memória muscular (toma o lugar do curso):** vês o caso, fazes no cubo e o tempo mede. Nunca se escolhe notação. Um caso só passa a "Sei" quando sai limpo e abaixo do tempo alvo várias vezes seguidas (5 por omissão); uma falha volta ao zero, uma resolução lenta não soma nem tira, espreitar o algoritmo não conta. Poucos casos de cada vez, e cada caso novo começa com os fingertricks à vista.
- **Falhas com cubo Bluetooth:** a execução aparece jogada a jogada, com a jogada em que paraste ou te enganaste. Se for sempre a mesma, o treino diz qual é.
- **Fingertricks por caso:** o algoritmo em câmara lenta (0,25×, 0,5×, 1×), em repetição, com o dedo de cada jogada. Podes juntar um vídeo das tuas mãos em cada caso; fica só neste browser.
- **Set de F2L:** 41 casos, cada um com alternativas e com o algoritmo para os quatro slots. Também na página Algoritmos.
- **O meu algoritmo em todos os sets** (F2L, OLL, PLL, COLL, ZBLL e 2x2), na página Algoritmos e nos Treinos. É verificado no cubo antes de ser guardado e passa a ser usado em todo o site.
- **Metrónomo de look-ahead:** uma jogada por batida; aguentas, sobe 4%; paras, desce 6%.
- **Inspeção de xcross:** scrambles cuja cruz mais primeiro par tem de 3 a 8 jogadas, com solver próprio, pistas e verificação do que escreves.

### A tua evolução
- **Diagnóstico semanal:** os últimos sete dias contra os sete anteriores, a fase mais fraca e o treino para ela.
- **Treino de hoje:** 15, 30 ou 60 minutos feitos a partir dos teus tempos, para ir riscando.
- **Quando é que lá chego?:** a data provável de uma média, com margem. Se não há dados ou não estás a melhorar, diz isso em vez de inventar.

### Cronómetro
- **Fases sem cubo inteligente:** com "Fases" ligado, Espaço (ou um toque) no fim da cruz, do F2L e da OLL marca cada fase; a quarta vez para o tempo.

### Competições
- **Dia de competição:** os teus grupos, mesas, tarefas de staff e horário da WCA, o que vem a seguir, ficheiro para o calendário e lista do que levar. Fica guardado no aparelho.
- **Os teus grupos no calendário e nos lembretes:** os grupos e o horário (os mesmos do competitiongroups.com) no Calendário do iPhone e no Google Calendar, por subscrição, por isso mudam se o teu grupo mudar. Escolhes só o que é teu ou o horário todo, e o aviso de 5 a 30 minutos antes. Também um a um no Google, em ficheiro, e nos Lembretes do iPhone com um atalho que se prepara uma vez.
- **Previsão de pódio:** a tua média contra a de todos os inscritos, com o lugar mais provável e a média de que precisas.

### Páginas
- **Perfil da WCA (`#stats`):** as caixas ficam numa coluna ao centro em vez de irem de uma ponta à outra do ecrã, com as competições e as medalhas numa só linha. No telemóvel, a tabela de recordes voltou a ser uma tabela.
- **Caixas em Competições e Amigos** para o dia de competição, a previsão de pódio, as ligas e os clubes.

### Ligas e clubes
- **Ligas semanais:** cinco scrambles iguais para todos, cinco divisões, o melhor quinto sobe e o último quinto desce.
- **Clubes:** escola, cidade ou amigos, com código para entrar, ranking semanal e um duelo por semana.

## 14 de dezembro de 2026

### Treinos
- **Curso de algoritmos (estilo lições curtas, pensado para telemóvel):** o primeiro cartão da página Treinos. PLL, OLL, COLL e ZBLL num caminho de lições: cada lição traz dois casos novos (quatro no ZBLL, agrupados pelo caso de cantos) e passa por eles em exercícios pequenos: conhecer o caso, escolher o algoritmo, reconhecer o caso (pelo nome, ou pela imagem a partir do algoritmo), montar o algoritmo com peças e fazê-lo no cubo. As respostas erradas voltam no fim da lição. Cada unidade fecha com um teste, e "Saltar para aqui" deixa passar à frente o que já sabes.
- **XP, meta diária, dias seguidos e corações:** 10 XP por lição (+5 sem erros), 20 por teste; meta diária de 10, 20, 30 ou 50 XP; cinco corações, um perdido por erro e um recuperado a cada 30 minutos ou ao praticar (há também corações ilimitados). Cada caso tem uma força de 0 a 5 que marca quando volta (1, 2, 4, 8, 16 dias), e "Praticar" traz primeiro os casos atrasados e os mais fracos. O estado dos casos é o mesmo da página Algoritmos.
- **Lição em ecrã inteiro no telemóvel:** barra de progresso, botão grande de Verificar/Continuar com a resposta a verde ou a vermelho, teclas 1–4 e Enter no computador.
- **Cubo Bluetooth para aprender:** liga um cubo inteligente (GAN, GoCube / Rubik's Connected, Giiker e outros que o cubing.js conhece) e o exercício "Faz no cubo" segue o setup jogada a jogada, começa o tempo no primeiro movimento e para quando o cubo fica resolvido, com botão para sincronizar. Se o cronómetro já tiver um cubo ligado, é esse que é usado. Ajuda por aparelho: no Android Chrome com Bluetooth e "Dispositivos próximos"; no computador Chrome ou Edge; no iPhone e iPad, onde nenhum browser tem Bluetooth, abrir a página num browser com Web Bluetooth (por exemplo o Bluefy), com botão para copiar o link.
- **Sets de algoritmos com cubo Bluetooth:** no modo Treinar, com um cubo ligado, o setup aparece a acender e o tempo começa e para sozinho.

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
