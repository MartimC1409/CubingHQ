# Fase 0 — o que é possível e o que não é (resumo de uma página)

> 20/12/2026. Baseado na documentação oficial dos fornecedores e serviços, lida através de um índice de pesquisa (esta sessão não tem acesso direto a esses sites). **Nada foi ainda medido com chaves reais:** a auditoria (`npm run auditar`) confirma ou corrige tudo isto quando houver chaves. Detalhe em `COBERTURA.md`, `CUSTOS.md`, `LEGAL.md` e `FONTES-NOTICIAS.md`.

## Possível a custo zero

| O quê | Como | Limite |
|---|---|---|
| Calendário, resultados e classificações de 12 competições (Liga Portugal, Champions, as 5 grandes ligas, Eredivisie, Championship, Brasileirão, Mundial, Europeu) | football-data.org grátis | Resultados **com atraso**; sem marcadores, onzes nem estatísticas |
| Eventos, onzes e (a confirmar) estatísticas da Liga Portugal e das equipas portuguesas mais seguidas | Highlightly Basic | **100 pedidos por dia** para tudo |
| Ao vivo «a sério» (até 90 s) | Highlightly | Só em dias leves (ex.: terça com 2 jogos portugueses). Num sábado cheio, ~1 atualização a cada 11 min |
| Liga 2, Liga 3, CdP, Taças, feminino, sub-23 | Highlightly, se tiver (a auditoria diz) | Mesma quota diária |
| Futebol distrital (começando pela AF Porto) | Backoffice, importação CSV, contas de clube e comunidade com modelo de confiança | Depende de pessoas a contribuir; parcerias ajudam (`PARCERIAS.md`) |
| Notícias | RSS públicos: título, excerto, hora e link | Feeds e termos por verificar, fonte a fonte |
| Classificações calculadas por nós (casa, fora, ao vivo provisória, deduções, pontos transportados) | Código próprio testado | Critérios de desempate configurados por competição |
| Alojamento | Supabase Free (base de dados, worker com pg_cron, Realtime) + Vercel Hobby | 200 ligações Realtime em simultâneo (acima disso, polling com cache); **Vercel Hobby só para uso não comercial** |

## Não é possível a custo zero

- **Ao vivo em todos os jogos** da Liga Portugal num dia cheio, e ao vivo em qualquer competição internacional (a football-data.org grátis tem atraso).
- **Ratings, percentis e comparador ricos** se a Highlightly gratuita não der estatísticas por jogador (a confirmar). Sem elas, a Fase 3 fica limitada às competições com esses dados.
- **xG e mapas de remates**: nenhuma fonte gratuita confirmada. Os separadores ficam escondidos.
- **Uso comercial** (publicidade, assinaturas): a football-data.org grátis é para uso não comercial e a Vercel Hobby também. Exige planos pagos e acordo com os fornecedores.
- **Emblemas e fotografias** dos fornecedores: precisam de autorização dos titulares. Usamos escudo genérico com iniciais e silhueta.
- **Dados distritais automáticos**: não há API licenciada; scraping de sites (zerozero, FPF, associações) está fora de questão.

## Competições escondidas até haver fonte

Ficam no catálogo (`src/config/competicoes.ts`), prontas a ativar: as que a auditoria não confirmar em nenhuma fonte gratuita (provavelmente algumas taças estrangeiras, Youth League, sub-19 e parte do resto do mundo).

## Os três riscos, depois da Fase 0

1. **Quota da Highlightly** (100/dia): obriga a racionar o ao vivo e a escolher que jogos acompanhar. Mitigação: prioridades com reserva para o ao vivo, uma resposta guardada nunca se pede duas vezes, classificação calculada por nós.
2. **Termos e uso comercial**: o produto pode crescer, mas os planos gratuitos não permitem receitas. Mitigação: manter o projeto não comercial até decidir; perguntas para advogado em `LEGAL.md`.
3. **Cobertura real ainda não medida**: os níveis A–D são hipóteses até à auditoria. Mitigação: a interface adapta-se ao nível guardado por competição e época, e o modo demo mostra os quatro níveis.

## O que preciso de ti

1. **Criar duas contas gratuitas** e pôr as chaves no ficheiro `.env.local` (instruções no `README.md`, secção «Chaves»). Nunca as coles na conversa.
2. **Decidir** se o projeto fica não comercial por agora (recomendado) — muda o que podemos usar.
3. Mais tarde (Fase 2 em produção): contas gratuitas no Supabase e na Vercel. **Publicar ao público pela primeira vez só com a tua autorização.**
