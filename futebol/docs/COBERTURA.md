# Cobertura de dados

> Gerado por `npm run auditar` em 20/12/26, 14:42 (hora de Lisboa). Não editar à mão: volta a correr o script.

## Estado: auditoria por executar

Ainda não há chaves de API, por isso **nada abaixo foi medido**. Os níveis são as hipóteses do enunciado (secção 3.3) e servem só para planear. Para medir:

1. Cria as contas gratuitas (ver `README.md`, secção «Chaves») e põe as chaves em `.env.local`.
2. Corre `npm run auditar` num computador com acesso à internet (ou o workflow «Auditoria de cobertura» no GitHub).
3. O script gasta no máximo 60 pedidos na football-data.org (a 1 por 6,5 s) e 40 dos 100 pedidos diários da Highlightly.

## Fornecedores

| Fornecedor | Estado | Pedidos feitos | Da cache | Notas |
|---|---|---|---|---|
| football-data.org | sem chave | 0 | 0 | FOOTBALL_DATA_API_KEY não definida. |
| Highlightly | sem chave | 0 | 0 | HIGHLIGHTLY_API_KEY não definida. |

## Resumo por competição

| Competição | Âmbito | Esperado | Medido | Fontes |
|---|---|---|---|---|
| Liga Portugal | portugal | A | — | — |
| Liga Portugal 2 | portugal | B | — | — |
| Liga 3 | portugal | C | — | — |
| Campeonato de Portugal | portugal | C | — | — |
| Taça de Portugal | portugal | B | — | — |
| Taça da Liga | portugal | B | — | — |
| Supertaça | portugal | B | — | — |
| Liga feminina | portugal | C | — | — |
| Taça de Portugal feminina | portugal | C | — | — |
| Liga Revelação (sub-23) | portugal | C | — | — |
| Campeonato Nacional de Juniores (sub-19) | portugal | D | — | — |
| Liga dos Campeões | internacional | A | — | — |
| Liga Europa | internacional | A | — | — |
| Liga Conferência | internacional | B | — | — |
| Supertaça Europeia | internacional | B | — | — |
| UEFA Youth League | internacional | D | — | — |
| Liga dos Campeões feminina | internacional | B | — | — |
| Liga das Nações | internacional | B | — | — |
| Campeonato da Europa | internacional | A | — | — |
| Qualificação para o Europeu | internacional | B | — | — |
| Premier League | internacional | A | — | — |
| LaLiga | internacional | A | — | — |
| Serie A | internacional | A | — | — |
| Bundesliga | internacional | A | — | — |
| Ligue 1 | internacional | A | — | — |
| Championship | internacional | B | — | — |
| LaLiga 2 | internacional | B | — | — |
| Eredivisie | internacional | B | — | — |
| Liga belga | internacional | B | — | — |
| Liga turca | internacional | B | — | — |
| Liga escocesa | internacional | B | — | — |
| Liga grega | internacional | B | — | — |
| Taça de Inglaterra | internacional | B | — | — |
| Taça do Rei | internacional | B | — | — |
| Taça de Itália | internacional | B | — | — |
| Taça da Alemanha | internacional | B | — | — |
| Taça de França | internacional | B | — | — |
| Brasileirão Série A | internacional | B | — | — |
| Taça do Brasil | internacional | B | — | — |
| Liga argentina | internacional | B | — | — |
| MLS | internacional | B | — | — |
| Liga saudita | internacional | B | — | — |
| Taça Libertadores | internacional | B | — | — |
| Taça Sul-Americana | internacional | B | — | — |
| Campeonato do Mundo | internacional | A | — | — |
| Qualificação para o Mundial | internacional | B | — | — |
| Mundial de Clubes | internacional | B | — | — |
| Copa América | internacional | B | — | — |
| Taça das Nações Africanas | internacional | B | — | — |
| Amigáveis de seleções | internacional | C | — | — |

Competições sem nível medido ficam **escondidas** na app, prontas a ativar quando houver fonte (regra do plano gratuito).

## Como ler

- **sim**: visto em jogos reais. **com atraso**: existe mas não é tempo real. **parcial**: só nalguns jogos ou incompleto.
- **bloqueado no plano**: o fornecedor respondeu 403 (o plano não inclui). **não**: pedido feito e o dado não veio. **não testado**: sem chave, sem jogo adequado ou limite atingido.
- O nível combina as fontes: a football-data.org é a base (calendário, resultados, classificação) e a Highlightly o detalhe, limitado a 100 pedidos por dia.
