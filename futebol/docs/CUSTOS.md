# Custos e quotas

> Gerado por `npm run custos` a partir de `src/ingestion/orcamento.ts`. Preços e limites lidos nas páginas oficiais a 20/12/2026 (via índice de pesquisa, porque a rede desta sessão bloqueia os sites); confirmar antes de qualquer contratação.

## Resposta curta

- **A custo zero, a football-data.org chega e sobra** para calendário, resultados (com atraso) e classificações das 12 competições do plano gratuito: um sábado cheio gasta cerca de 649 pedidos, longe do limite de 10 por minuto (14 400 por dia).
- **A Highlightly gratuita (100 pedidos por dia) não dá para «ao vivo» a sério num sábado.** Com os jogos da Liga Portugal e da Liga 2 acompanhados, o resultado só pode ser atualizado, em média, a cada 11 min. O objetivo dos 90 segundos (secção 13) só se cumpre em dias com poucos jogos acompanhados ou com um plano pago.
- Por isso a interface nunca diz «ao vivo» sem mais: mostra o minuto e «atualizado há X min» quando os dados têm mais de 3 minutos (secção 8.6).
- O consumo **não cresce com o número de visitantes**: só o worker fala com os fornecedores.

## Pressupostos

- Um jogo ocupa 115 minutos (90 + intervalo + descontos).
- football-data.org: lista de jogos do dia pedida a cada 60 s enquanto houver jogos (um só pedido devolve todas as competições do plano); calendário dos próximos 7 dias 4 vezes por dia; verificação 1 h e 24 h depois do fim; classificação depois de cada grupo de jogos terminado.
- Highlightly, só nos jogos acompanhados (Liga Portugal e equipas portuguesas mais seguidas): 1 pedido de onzes por jogo, um pedido de eventos por golo (2,7 golos por jogo em média), detalhe completo no apito final, classificação da fonte uma vez por dia (a nossa é calculada a partir dos resultados). O que sobra da quota vai para o polling do resultado, com um pedido por liga a cobrir todos os jogos dessa liga no dia.
- Cenários ilustrativos, não um calendário real.

## Terça-feira normal (noite de Liga dos Campeões)

9 jogos da Liga dos Campeões (2 às 17h45 e 7 às 20h00), dois deles com equipas portuguesas, e 8 jogos do Championship (19h45). Sem Liga Portugal.

**football-data.org (plano gratuito: 10 pedidos por minuto)**

| Pedidos | Por dia |
|---|---|
| Calendário dos próximos 7 dias | 4 |
| Lista do dia durante os jogos (245 min com jogos) | 245 |
| Verificação 1 h e 24 h depois | 6 |
| Classificações | 3 |
| **Total** | **258** (pico de 2 por minuto) |

Dentro do limite: sim (10 por minuto).

**Highlightly (plano Basic: 100 pedidos por dia)**

| Pedidos | Por dia |
|---|---|
| Jogos do dia por liga acompanhada | 1 |
| Onzes | 2 |
| Eventos a cada golo | 5 |
| Detalhe no apito final | 2 |
| Classificação da fonte (validação diária) | 1 |
| Subtotal fixo | 11 |
| Sobra para seguir o resultado | 89 |
| Minutos de jogo a seguir (somados por liga) | 115 |
| **Intervalo médio possível entre atualizações** | **1,3 min** |
| Pedidos precisos para atualizar a cada 60 s | 126 |

Objetivo de 90 s cumprido no plano gratuito: **sim**.

## Sábado cheio

Liga Portugal (4 jogos: 15h30, 18h00, 20h30, 20h30), Liga 2 (3), Liga 3 (4) e as grandes ligas europeias e o Championship (35 jogos entre as 11h30 e as 20h00).

**football-data.org (plano gratuito: 10 pedidos por minuto)**

| Pedidos | Por dia |
|---|---|
| Calendário dos próximos 7 dias | 4 |
| Lista do dia durante os jogos (595 min com jogos) | 595 |
| Verificação 1 h e 24 h depois | 30 |
| Classificações | 20 |
| **Total** | **649** (pico de 4 por minuto) |

Dentro do limite: sim (10 por minuto).

**Highlightly (plano Basic: 100 pedidos por dia)**

| Pedidos | Por dia |
|---|---|
| Jogos do dia por liga acompanhada | 2 |
| Onzes | 7 |
| Eventos a cada golo | 19 |
| Detalhe no apito final | 7 |
| Classificação da fonte (validação diária) | 2 |
| Subtotal fixo | 37 |
| Sobra para seguir o resultado | 63 |
| Minutos de jogo a seguir (somados por liga) | 690 |
| **Intervalo médio possível entre atualizações** | **11 min** |
| Pedidos precisos para atualizar a cada 60 s | 727 |

Objetivo de 90 s cumprido no plano gratuito: **não**.

## Planos dos fornecedores de dados

| Fornecedor e plano | Preço | Limite | O que muda para nós | Estado da informação |
|---|---|---|---|---|
| football-data.org Free | 0 € | 10 pedidos/min, 12 competições | Base: calendário, resultados com atraso, classificações | Confirmado (página de preços) |
| football-data.org Free + Deep Data | 29 €/mês | 30 pedidos/min | Resultados ao vivo, onzes, marcadores, cartões, plantéis | Confirmado (página de preços) |
| football-data.org Standard | 49 €/mês | 30 competições; 60/min na página de preços, 30/min na página de política | Mais competições | **Por confirmar** (páginas contraditórias) |
| football-data.org Advanced | 99 €/mês | 50 competições, 100/min | Mais competições | Confirmado (página de preços) |
| Highlightly Basic | 0 € | 100 pedidos/dia, sem limite por minuto | Detalhe e ao vivo racionado (ver acima) | Confirmado (documentação) |
| Highlightly pagos | de 5,99 a 57,99 US$/mês, conforme a página | 7 500 / 25 000 / 75 000 pedidos/dia nos planos de 12,49 / 25,99 / 57,99 US$ | Ao vivo a cada 60 s em todas as ligas acompanhadas | **Por confirmar** (valores diferentes entre páginas) |
| API-Football | — | Grátis: 100 pedidos/dia e épocas limitadas; Pro: 7 500/dia | Cobre Liga 3, CdP por séries, sub-23, sub-19, feminina | Dados do enunciado; preço **por confirmar** |
| Sportmonks | por liga | — | xG da Liga Portugal | Dados do enunciado; preço **por confirmar** |

Com 7 500 pedidos por dia (primeiro plano pago com esse limite em qualquer dos dois fornecedores de detalhe), o sábado cheio precisaria de cerca de 727 pedidos para atualizar a cada 60 s os jogos acompanhados: cabe com folga. **Mudar de plano é decisão tua** (secção 14).

## Infraestrutura (planos gratuitos)

| Serviço | Limite relevante | O nosso uso previsto | Risco |
|---|---|---|---|
| Supabase Free | Base de dados 500 MB por projeto | Uma época de 12 competições + Liga Portugal com eventos: dezenas de MB | Baixo; cresce com notícias e estatísticas de jogador |
| Supabase Free | 500 000 invocações de Edge Functions por mês | Worker a cada minuto: ~44 600/mês; a cada 30 s em dias de jogo: ~60 000/mês | Baixo |
| Supabase Free | Cron (pg_cron): de segundo a segundo até uma vez por ano; até 8 jobs em simultâneo, 10 min cada | 1 job por minuto | Baixo |
| Supabase Free | Realtime: 200 ligações simultâneas, 2 milhões de mensagens por mês | Até 200 pessoas em simultâneo com atualização instantânea | **Médio**: acima disso a app passa a polling da API própria (com cache), sem custos extra |
| Supabase Free | Tráfego de saída 5 GB/mês (uma página antiga diz 10 GB) | As páginas servem-se da cache da Vercel; o browser só lê pequenas atualizações | Médio; **por confirmar** o valor |
| Supabase Free | Projeto pausa após 1 semana sem atividade | O worker corre todos os dias | Baixo |
| Vercel Hobby | **Só uso pessoal e não comercial** | Projeto sem receitas: cabe. Com publicidade ou receitas: plano Pro obrigatório | **Alto se houver receitas** |
| Vercel Hobby | Cron no máximo 1 vez por dia | Não se usa: os dados ao vivo dependem do pg_cron do Supabase (secção 8.1) | Nenhum |

## O que fica de fora a custo zero

- Resultado ao vivo «de verdade» (abaixo de 90 s) em todos os jogos da Liga Portugal num sábado cheio.
- Ao vivo nas outras competições: na football-data.org gratuita os resultados chegam com atraso.
- Estatísticas de jogador e ratings fora do que a Highlightly gratuita der (a confirmar na auditoria).
- Uso comercial (publicidade, assinaturas): os termos gratuitos da football-data.org e da Vercel Hobby não o permitem; ver `LEGAL.md`.

