/**
 * Conta de pedidos por dia (secção 8.5) → docs/CUSTOS.md.
 *   npm run custos
 * Os cenários e pressupostos estão em src/ingestion/orcamento.ts.
 */
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DEFAULT_ASSUMPTIONS, planDay, SCENARIOS, type DayPlan } from "../src/ingestion/orcamento";

const root = resolve(import.meta.dirname, "..");
const a = DEFAULT_ASSUMPTIONS;
const plans: DayPlan[] = SCENARIOS.map((s) => planDay(s, a));
const fmt = (n: number) => new Intl.NumberFormat("pt-PT").format(n);
const interval = (v: number | null) => (v === null ? "sem jogos" : Number.isFinite(v) ? `${String(v).replace(".", ",")} min` : "sem quota");

const lines: string[] = [];
const w = (s = "") => lines.push(s);

w("# Custos e quotas");
w();
w("> Gerado por `npm run custos` a partir de `src/ingestion/orcamento.ts`. Preços e limites lidos nas páginas oficiais a 20/12/2026 (via índice de pesquisa, porque a rede desta sessão bloqueia os sites); confirmar antes de qualquer contratação.");
w();
w("## Resposta curta");
w();
w("- **A custo zero, a football-data.org chega e sobra** para calendário, resultados (com atraso) e classificações das 12 competições do plano gratuito: um sábado cheio gasta cerca de " + fmt(plans[1]?.fd.total ?? 0) + " pedidos, longe do limite de 10 por minuto (14 400 por dia).");
w("- **A Highlightly gratuita (100 pedidos por dia) não dá para «ao vivo» a sério num sábado.** Com os jogos da Liga Portugal e da Liga 2 acompanhados, o resultado só pode ser atualizado, em média, a cada " + interval(plans[1]?.hl.liveIntervalMinutes ?? null) + ". O objetivo dos 90 segundos (secção 13) só se cumpre em dias com poucos jogos acompanhados ou com um plano pago.");
w("- Por isso a interface nunca diz «ao vivo» sem mais: mostra o minuto e «atualizado há X min» quando os dados têm mais de 3 minutos (secção 8.6).");
w("- O consumo **não cresce com o número de visitantes**: só o worker fala com os fornecedores.");
w();
w("## Pressupostos");
w();
w(`- Um jogo ocupa ${a.matchMinutes} minutos (90 + intervalo + descontos).`);
w(`- football-data.org: lista de jogos do dia pedida a cada ${a.fdPollSeconds} s enquanto houver jogos (um só pedido devolve todas as competições do plano); calendário dos próximos 7 dias ${a.fdFixtureRefreshes} vezes por dia; verificação 1 h e 24 h depois do fim; classificação depois de cada grupo de jogos terminado.`);
w(`- Highlightly, só nos jogos acompanhados (Liga Portugal e equipas portuguesas mais seguidas): ${a.lineupRequestsPerMatch} pedido de onzes por jogo, um pedido de eventos por golo (${String(a.goalsPerMatch).replace(".", ",")} golos por jogo em média), detalhe completo no apito final, classificação da fonte uma vez por dia (a nossa é calculada a partir dos resultados). O que sobra da quota vai para o polling do resultado, com um pedido por liga a cobrir todos os jogos dessa liga no dia.`);
w("- Cenários ilustrativos, não um calendário real.");
w();
for (const p of plans) {
  w(`## ${p.scenario.name}`);
  w();
  w(p.scenario.description);
  w();
  w("**football-data.org (plano gratuito: 10 pedidos por minuto)**");
  w();
  w("| Pedidos | Por dia |");
  w("|---|---|");
  w(`| Calendário dos próximos 7 dias | ${p.fd.fixtures} |`);
  w(`| Lista do dia durante os jogos (${fmt(p.fd.liveMinutes)} min com jogos) | ${fmt(p.fd.livePolling)} |`);
  w(`| Verificação 1 h e 24 h depois | ${p.fd.postMatch} |`);
  w(`| Classificações | ${p.fd.standings} |`);
  w(`| **Total** | **${fmt(p.fd.total)}** (pico de ${p.fd.peakPerMinute} por minuto) |`);
  w();
  w(`Dentro do limite: ${p.fd.peakPerMinute <= 10 ? "sim" : "não — o worker tem de espalhar as classificações"} (10 por minuto).`);
  w();
  w(`**Highlightly (plano Basic: ${a.hlDailyLimit} pedidos por dia)**`);
  w();
  w("| Pedidos | Por dia |");
  w("|---|---|");
  w(`| Jogos do dia por liga acompanhada | ${p.hl.fixtures} |`);
  w(`| Onzes | ${p.hl.lineups} |`);
  w(`| Eventos a cada golo | ${p.hl.goalEvents} |`);
  w(`| Detalhe no apito final | ${p.hl.postMatch} |`);
  w(`| Classificação da fonte (validação diária) | ${p.hl.standings} |`);
  w(`| Subtotal fixo | ${p.hl.fixed} |`);
  w(`| Sobra para seguir o resultado | ${p.hl.availableForLive} |`);
  w(`| Minutos de jogo a seguir (somados por liga) | ${fmt(p.hl.leagueLiveMinutes)} |`);
  w(`| **Intervalo médio possível entre atualizações** | **${interval(p.hl.liveIntervalMinutes)}** |`);
  w(`| Pedidos precisos para atualizar a cada 60 s | ${fmt(p.hl.idealTotalAt60s)} |`);
  w();
  w(`Objetivo de 90 s cumprido no plano gratuito: **${p.hl.meets90s ? "sim" : "não"}**.`);
  w();
}
w("## Planos dos fornecedores de dados");
w();
w("| Fornecedor e plano | Preço | Limite | O que muda para nós | Estado da informação |");
w("|---|---|---|---|---|");
w("| football-data.org Free | 0 € | 10 pedidos/min, 12 competições | Base: calendário, resultados com atraso, classificações | Confirmado (página de preços) |");
w("| football-data.org Free + Deep Data | 29 €/mês | 30 pedidos/min | Resultados ao vivo, onzes, marcadores, cartões, plantéis | Confirmado (página de preços) |");
w("| football-data.org Standard | 49 €/mês | 30 competições; 60/min na página de preços, 30/min na página de política | Mais competições | **Por confirmar** (páginas contraditórias) |");
w("| football-data.org Advanced | 99 €/mês | 50 competições, 100/min | Mais competições | Confirmado (página de preços) |");
w("| Highlightly Basic | 0 € | 100 pedidos/dia, sem limite por minuto | Detalhe e ao vivo racionado (ver acima) | Confirmado (documentação) |");
w("| Highlightly pagos | de 5,99 a 57,99 US$/mês, conforme a página | 7 500 / 25 000 / 75 000 pedidos/dia nos planos de 12,49 / 25,99 / 57,99 US$ | Ao vivo a cada 60 s em todas as ligas acompanhadas | **Por confirmar** (valores diferentes entre páginas) |");
w("| API-Football | — | Grátis: 100 pedidos/dia e épocas limitadas; Pro: 7 500/dia | Cobre Liga 3, CdP por séries, sub-23, sub-19, feminina | Dados do enunciado; preço **por confirmar** |");
w("| Sportmonks | por liga | — | xG da Liga Portugal | Dados do enunciado; preço **por confirmar** |");
w();
w("Com 7 500 pedidos por dia (primeiro plano pago com esse limite em qualquer dos dois fornecedores de detalhe), o sábado cheio precisaria de cerca de " + fmt(plans[1]?.hl.idealTotalAt60s ?? 0) + " pedidos para atualizar a cada 60 s os jogos acompanhados: cabe com folga. **Mudar de plano é decisão tua** (secção 14).");
w();
w("## Infraestrutura (planos gratuitos)");
w();
w("| Serviço | Limite relevante | O nosso uso previsto | Risco |");
w("|---|---|---|---|");
w("| Supabase Free | Base de dados 500 MB por projeto | Uma época de 12 competições + Liga Portugal com eventos: dezenas de MB | Baixo; cresce com notícias e estatísticas de jogador |");
w("| Supabase Free | 500 000 invocações de Edge Functions por mês | Worker a cada minuto: ~44 600/mês; a cada 30 s em dias de jogo: ~60 000/mês | Baixo |");
w("| Supabase Free | Cron (pg_cron): de segundo a segundo até uma vez por ano; até 8 jobs em simultâneo, 10 min cada | 1 job por minuto | Baixo |");
w("| Supabase Free | Realtime: 200 ligações simultâneas, 2 milhões de mensagens por mês | Até 200 pessoas em simultâneo com atualização instantânea | **Médio**: acima disso a app passa a polling da API própria (com cache), sem custos extra |");
w("| Supabase Free | Tráfego de saída 5 GB/mês (uma página antiga diz 10 GB) | As páginas servem-se da cache da Vercel; o browser só lê pequenas atualizações | Médio; **por confirmar** o valor |");
w("| Supabase Free | Projeto pausa após 1 semana sem atividade | O worker corre todos os dias | Baixo |");
w("| Vercel Hobby | **Só uso pessoal e não comercial** | Projeto sem receitas: cabe. Com publicidade ou receitas: plano Pro obrigatório | **Alto se houver receitas** |");
w("| Vercel Hobby | Cron no máximo 1 vez por dia | Não se usa: os dados ao vivo dependem do pg_cron do Supabase (secção 8.1) | Nenhum |");
w();
w("## O que fica de fora a custo zero");
w();
w("- Resultado ao vivo «de verdade» (abaixo de 90 s) em todos os jogos da Liga Portugal num sábado cheio.");
w("- Ao vivo nas outras competições: na football-data.org gratuita os resultados chegam com atraso.");
w("- Estatísticas de jogador e ratings fora do que a Highlightly gratuita der (a confirmar na auditoria).");
w("- Uso comercial (publicidade, assinaturas): os termos gratuitos da football-data.org e da Vercel Hobby não o permitem; ver `LEGAL.md`.");
w();
writeFileSync(join(root, "docs", "CUSTOS.md"), `${lines.join("\n")}\n`);
for (const p of plans) {
  console.log(`${p.scenario.name}: football-data.org ${p.fd.total} pedidos (pico ${p.fd.peakPerMinute}/min); Highlightly fixo ${p.hl.fixed}, sobra ${p.hl.availableForLive} para ${p.hl.leagueLiveMinutes} min de jogo → atualização a cada ${interval(p.hl.liveIntervalMinutes)}`);
}
