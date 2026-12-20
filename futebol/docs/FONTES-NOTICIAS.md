# Fontes de notícias

> Gerado por `npm run verificar-feeds` em 20/12/26, 14:47 (hora de Lisboa). Os termos de utilização são verificados à mão (coluna «Termos»).

## Estado: verificação por fazer

Esta execução não teve acesso à internet (todas as ligações falharam na resolução de nomes ou na ligação). **Nenhuma fonte está confirmada.** Corre `npm run verificar-feeds` num computador com internet, ou o workflow «Verificar feeds» no GitHub, e volta a gerar este ficheiro.

## Regras de utilização (secção 5.9)

- Guarda-se e mostra-se só: **título, fonte, hora, excerto curto que o próprio feed dá e link para o original**. Nunca o artigo completo, nunca a fotografia alojada por nós.
- Recolha a cada 5 minutos com `ETag` e `If-Modified-Since`; feeds sem estes cabeçalhos recolhem-se a cada 15 minutos.
- O HTML dos excertos é convertido em texto simples (sem etiquetas nem scripts) antes de guardar.
- Leitura com defesa contra SSRF: só http/https, sem IPs internos, com limite de tamanho e tempo (`src/lib/fetch-seguro.ts`).
- Uma fonte só se ativa (`enabled: true` em `src/config/fontes-noticias.ts`) depois de o feed funcionar **e** de os termos permitirem mostrar título, excerto e link numa app de terceiros. Na dúvida, fica desligada.
- Notícias de fontes de rumores levam a etiqueta «Rumor».

## Resultado

| Fonte | Âmbito | Feed | Como foi encontrado | Funciona | Notícias | Com hora | Com excerto | Pedido condicional | Termos |
|---|---|---|---|---|---|---|---|---|---|
| RTP Desporto | portugal | `https://www.rtp.pt/noticias/rss/desporto` | conhecido (diretório Feeder (pesquisa de 20/12/2026)) | não: getaddrinfo ENOTFOUND www.rtp.pt | — | — | — | — | por ler |
| A Bola | portugal | `https://www.abola.pt/rss-articles.xml` | conhecido (diretório Feedspot; o site mudou em julho de 2025) | não: getaddrinfo ENOTFOUND www.abola.pt | — | — | — | — | por ler (https://www.abola.pt/termos-e-condicoes) |
| Record | portugal | — | nenhum (endereço desconhecido) | não: getaddrinfo ENOTFOUND www.record.pt | — | — | — | — | por ler |
| O Jogo | portugal | — | nenhum (endereço desconhecido) | não: getaddrinfo ENOTFOUND www.ojogo.pt | — | — | — | — | por ler |
| Maisfutebol | portugal | — | nenhum (o site anuncia RSS no cabeçalho; endereço desconhecido) | não: getaddrinfo ENOTFOUND maisfutebol.iol.pt | — | — | — | — | por ler |
| Observador | portugal | — | nenhum (endereço desconhecido (feed geral, filtrar desporto)) | não: getaddrinfo ENOTFOUND observador.pt | — | — | — | — | por ler |
| BBC Sport | internacional | `https://feeds.bbci.co.uk/sport/football/rss.xml` | conhecido (vários diretórios de feeds) | não: getaddrinfo ENOTFOUND feeds.bbci.co.uk | — | — | — | — | por ler |
| The Guardian | internacional | `https://www.theguardian.com/football/rss` | conhecido (diretórios Feedspot e Feeder) | não: getaddrinfo ENOTFOUND www.theguardian.com | — | — | — | — | por ler |
| Marca | internacional | — | nenhum (endereço desconhecido) | não: getaddrinfo ENOTFOUND www.marca.com | — | — | — | — | por ler |
| kicker | internacional | — | nenhum (endereço desconhecido) | não: getaddrinfo ENOTFOUND www.kicker.de | — | — | — | — | por ler |
| L'Équipe | internacional | — | nenhum (endereço desconhecido) | não: getaddrinfo ENOTFOUND www.lequipe.fr | — | — | — | — | por ler |
| La Gazzetta dello Sport | internacional | — | nenhum (endereço desconhecido) | não: getaddrinfo ENOTFOUND www.gazzetta.it | — | — | — | — | por ler |

Fontes a funcionar nesta execução: 0 de 12.

## Termos: o que confirmar em cada fonte antes de ativar

1. Se o feed pode ser usado por uma aplicação de terceiros (alguns jornais limitam o RSS a leitores pessoais).
2. Se é permitido mostrar o excerto do feed, ou só o título e o link.
3. Se é obrigatória alguma atribuição (nome, logótipo) e de que forma.
4. Se o uso comercial (publicidade na app) muda as condições.

Respostas a registar aqui, com a data e o link para a página de termos lida.

