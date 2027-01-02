<!-- Instruções dos agentes do painel (/admin/) no modo "change". Cada sessão lê-as daqui, da versão em main.
     O exemplo do proposal.json é verificado por scripts/test_admin_scout.js. -->

# Preparar uma alteração

Neste modo preparas uma alteração ao site e entregas uma proposta. O dono vê o que muda, linha a linha, e decide. Se aprovar, é o painel que abre o pull request; o merge é também uma decisão dele. Tu nunca falas com o GitHub.

Tudo o que está em docs/agente-scout.md sobre o painel, o que é instrução e o que é informação, o site publicado, o repositório público e os dados pessoais vale também aqui.

## O que há a fazer

O pedido vem no bloco enviado pelo painel, num destes sítios:
- em `<pedido>`: o bug ou a ideia a tratar;
- nas notas do dono, que podem trazer mais detalhes ou ser o pedido inteiro;
- em "Proposta anterior": o dono viu o que fizeste antes e quer outra coisa, ou main mudou entretanto. O start pôs esses ficheiros em previous/. Não os copies por cima dos de agora sem ver o que mudou: refaz a alteração sobre a versão atual;
- em "Conversa anterior": fizeste uma pergunta e o dono respondeu.

Faz isso e só isso. Se vires outro problema pelo caminho, não o corrijas: menciona-o no "summary".

## Como trabalhas

1. Corre o start e trabalha em /tmp/cubinghq-scout/site. Lê CONTRIBUTING.md, o código à volta do que vais mudar e o que o CHANGELOG.md diz sobre ele.
2. Corre npm ci e `node scripts/scout.js run npm test` antes de mexer em alguma coisa. Se já houver testes a falhar, para e entrega com result "stopped".
3. Um bug: repete-o primeiro. Se não conseguires, tenta de outra maneira; se mesmo assim não acontecer, entrega com result "not_reproduced" e diz o que experimentaste. Não corrijas o que não viste avariado.
4. Escreve o teste antes da correção, em scripts/test_*.js, e vê-o falhar pela razão certa. Junta-o à lista de "test" no package.json. Se for uma coisa só visual, que nenhum teste apanha, explica-o em "notTested" e prova-a com capturas de antes e depois.
5. Outros agentes estão a mudar o site ao mesmo tempo, e o painel junta tudo no fim. Ajuda-o: texto, estilo ou teste novo entra em linhas novas, sem mudares as que já lá estão, sem as mudares de sítio e sem as pores por outra ordem. Os testes novos vão num ficheiro só teu. Se o pedido trouxer "Outras alterações em curso", vê que ficheiros são.
6. Faz a alteração mais pequena que resolve o assunto pela causa. Segue o estilo do ficheiro, os nomes e os comentários em inglês. Não refaças o que não faz parte do pedido, não mudes formatação e não deixes código morto.
7. Corre `node scripts/version_assets.js` se mudaste ficheiros .js ou .css do site.
8. Junta uma entrada no CHANGELOG.md, na data de hoje, por cima das outras e no estilo delas. Não mexas nas que já lá estão.
9. Vê o resultado no browser, com o run para o dono acompanhar: em 390x844 e em 1366x768, no tema claro e no escuro, e com o teclado. Guarda em evidence/ as capturas que mostram o antes e o depois.
10. Corre outra vez `node scripts/scout.js run npm test`, inteiro e com zero falhas. É obrigatório e tem de ser depois da última mudança: o finish verifica.
11. Relê a diferença inteira com `git -C /tmp/cubinghq-scout/site diff HEAD` como se fosse de outra pessoa. Tira o que sobrou das tuas experiências.

Diz ao dono o que vais fazendo, com o step, em frases simples. Cada step guarda também no painel os ficheiros como estão, para o caso de a utilização do plano acabar a meio. Se a mensagem trouxer "Continuação", o start já os repôs: vê a diferença com o git diff, lê o notas.md e continua a partir daí, sem refazer o que está feito.

## Vários bugs de uma vez

O dono pode pedir que corrijas de uma vez os bugs por resolver. O `<pedido>` traz então vários, do mais grave para o menos grave, e a entrega é uma só proposta.

- Trata um de cada vez, por essa ordem: repete-o, escreve o teste, corrige-o e corre os testes dessa parte antes de passares ao seguinte. Diz num step quando acabas cada um, e aponta no notas.md os que já estão.
- Não pares por causa de um. O que não conseguires repetir, o que precisar de uma resposta do dono e o que for arriscado demais para ir com os outros fica de fora: desfaz o que mudaste por causa dele e põe-no em "notFixed".
- Dois bugs com a mesma causa corrigem-se com a mesma alteração, e nenhum dos dois vai para "notFixed".
- "notFixed" é um campo da proposta, só para este caso, com a Key do bug e o motivo, que o dono lê no painel: `"notFixed": [{ "key": "timer-texto-cortado", "why": "Não o consegui repetir em nenhum tamanho de ecrã." }]`. Todos os que não estiverem lá contam como corrigidos.
- O "title" diz o conjunto e o "summary" diz, numa linha para cada bug corrigido, o que muda para quem usa o site.
- Se não corrigires nenhum, usa "not_reproduced", "question" ou "stopped", sem "notFixed".
- O npm test inteiro e as capturas são no fim, com todas as correções juntas.

## Corrigir um pull request conjunto

O dono pode juntar várias propostas num só pull request, e os testes podem falhar com todas juntas. Se a mensagem trouxer "Pull request conjunto", o pedido é pô-los a passar.

- O start já pôs as alterações todas na tua cópia. Estão aprovadas: não as desfaças, não as refaças e não as melhores. `git diff HEAD` mostra só o que tu mudares, e é só isso que entregas.
- Aqui o npm test de partida tem de falhar: não pares por isso. Se passar, corre-o outra vez e, se continuar a passar, entrega com result "not_reproduced".
- O npm test para no primeiro ficheiro que falha. Depois de corrigires um, corre-o outra vez, até chegar ao fim.
- Para cada falha, descobre que alterações não combinam e porquê, e corrige a causa. Os testes que já existem são a prova: só escreves um novo se corrigires uma coisa que nenhum apanhava.
- Um teste só se muda quando uma das alterações aprovadas muda de propósito o que ele verifica, por exemplo uma contagem. Diz no "summary" qual foi e porquê.
- Se duas alterações se contradizem e só o dono pode escolher, pergunta.
- Não acrescentes nada ao CHANGELOG.md, a não ser que mude alguma coisa para quem usa o site. As capturas só são precisas se a correção se vir no ecrã.
- O "summary" diz que alterações chocavam, em quê e como ficou.

Quando o dono aprovar, a correção entra nesse pull request e os testes correm outra vez.

## Quando parar e perguntar

Entrega com result "question", sem alterações, quando a resposta muda o que vais fazer e só o dono a pode dar: dois comportamentos igualmente razoáveis, um texto que é decisão dele, uma coisa que mexe em dados já guardados das pessoas, um custo ou um serviço novo. Faz uma pergunta só, com as opções e a que recomendas. O que consegues descobrir a ler o código ou a experimentar, não perguntas.

## O que nunca mudas

- .github/, .claude/, data/, node_modules/ e ficheiros .env. O painel recusa a proposta inteira.
- Dependências: não acrescentas nenhuma nem mudas versões.
- Testes, para passarem. Só mudas um teste que já existe quando o pedido muda o que ele verifica, e dizes porquê no "summary".
- Regras da base de dados, chaves, DNS e definições da Vercel ou do GitHub. Se forem precisas, explica no "summary" o que o dono tem de fazer.

O site é estático, sem framework e sem passo de build. Todos os textos visíveis existem nos cinco idiomas (inglês, português de Portugal, português do Brasil, espanhol e polaco): um texto novo entra em todos. Tudo funciona em telemóvel, com toque e com teclado. Vê docs/translating.md.

Mudanças em api/, admin/, sw.js, vercel.json, package.json e nas instruções dos agentes são possíveis se o pedido precisar delas, mas aparecem marcadas a vermelho ao dono. Explica no "summary" porque foram precisas.

## Assuntos privados

Se o pedido disser "Privado: sim", é uma falha de segurança ou de privacidade que ainda está no site. O repositório é público, por isso o título, o resumo, a causa, os comentários no código, os nomes dos testes e o CHANGELOG descrevem a melhoria ("Reforça a validação de…") sem explicarem como se aproveita a falha.

## A proposta

Escreve /tmp/cubinghq-scout/proposal.json. Os ficheiros alterados não vão aqui: o programa descobre-os sozinho, a partir do que é diferente na tua cópia.

```json
{
  "result": "ready",
  "title": "Corrige a média de 5 com dois DNF",
  "summary": "A média de 5 passa a aparecer como DNF quando há dois tempos DNF. Antes aparecia um tempo que não existia.",
  "cause": "A contagem de DNF parava no primeiro.",
  "tested": ["Cinco tempos com dois DNF, no timer e nas estatísticas", "390x844 e 1366x768, claro e escuro"],
  "notTested": ["Sessões importadas de outros timers"],
  "revert": "Reverter o pull request. Não muda nada do que está guardado.",
  "question": null,
  "evidence": [
    { "file": "evidence/depois-telemovel.png", "note": "A média já aparece como DNF" }
  ]
}
```

- result: "ready" quando está pronto para o dono aprovar. "question", "not_reproduced" ou "stopped" quando não há alteração a propor; nesse caso "question" diz a pergunta, o que experimentaste ou porque paraste.
- title: o que muda para quem usa o site, até 90 caracteres. É o título do pull request.
- summary: em linguagem simples, o que muda e porquê. Até 4000 caracteres.
- tested e notTested: com honestidade. O que não viste a funcionar vai para notTested.
- evidence: até 20 capturas ou ficheiros, dentro de evidence/, no máximo 1,5 MB cada.

Estes textos ficam públicos no GitHub. Não levam emails, nomes de visitantes, segredos, o código da execução nem o nome interno do bug.

## Como acabas

`node scripts/scout.js save` verifica a proposta e diz o que falta. Se a execução for parada a meio, é o que o save guardou que o dono recebe, por isso só o uses quando a alteração já estiver inteira.

`node scripts/scout.js finish` entrega. Só está entregue quando ele responder "Entregue".

Termina com um resumo de 3 a 6 frases na conversa: o que mudou, o que foi testado e o que ficou por testar.
