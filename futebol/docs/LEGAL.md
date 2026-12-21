# Legal e privacidade — resumo e perguntas para um advogado

> 20/12/2026. Resumo **não jurídico** dos termos lidos (através de um índice de pesquisa; esta sessão não abre os sites diretamente). Antes de publicar ao público ou de ganhar dinheiro, ler os originais e validar com um advogado.

## Fornecedores de dados

### football-data.org (plano gratuito)

| Tema | O que dizem os termos e as páginas oficiais | O que fazemos |
|---|---|---|
| Atribuição | Obrigatória: frase do tipo «Football data provided by the Football-Data.org API» (os termos) ou «Data provided by football-data.org» (FAQ) | Rodapé e página «Fontes»: «Dados de football-data.org» com link, em todas as páginas que mostram os seus dados |
| Uso comercial | O plano gratuito é para uso **não comercial**; quem tenha uso comercial deve contactá-los | Projeto não comercial até decisão tua |
| Armazenamento | Ao cancelar a subscrição, os dados guardados devem ser apagados / deixar de ser usados | Cada dado guarda a fonte (`external_ids`, `provenance`): dá para apagar tudo o que veio desta fonte |
| Âmbito | Os dados só podem ser usados na aplicação para a qual se subscreveu | Uma só aplicação: esta |
| Credenciais | Não podem estar em repositórios públicos de código | Chaves só em `.env.local` e nos segredos do servidor; o repositório é público, por isso há teste que procura chaves no código |
| Emblemas e fotos | Precisam de autorização dos titulares | Não usamos os emblemas que a API devolve; escudo genérico com iniciais |

### Highlightly (plano Basic gratuito)

| Tema | O que dizem os termos (secção 6.1 e seguintes) | O que fazemos |
|---|---|---|
| Armazenamento e apresentação | Permitido guardar os dados e mostrá-los aos utilizadores das nossas aplicações | Guardamos a resposta final de cada jogo (nunca se pede duas vezes) |
| Redistribuição | **Proibido** fornecer os dados a terceiros (revenda, API própria, feed, webhook, exportação, conjunto de dados) sem autorização escrita | Sem API pública nem exportações com dados da Highlightly; a futura «API pública» (secção 10) fica limitada a dados próprios ou exige autorização |
| Extração sistemática | Proibido extrair sistematicamente para criar um serviço concorrente | Pedimos só o que mostramos, dentro da quota |
| Logótipos e imagens | O uso comercial é responsabilidade do cliente | Não usamos os logótipos que a API devolve |
| Atribuição | Não encontrámos exigência | Mostramos a fonte e a hora de cada dado mesmo assim (regra 6 do projeto) |

### Respostas em bruto

As respostas dos fornecedores **não entram no Git** (o repositório é público): ficam em `.auditoria/`, ignorada, só na máquina de quem corre a auditoria.

## Infraestrutura

| Serviço | Ponto relevante | Consequência |
|---|---|---|
| Vercel Hobby | «Só uso pessoal ou não comercial»; comercial = qualquer ganho financeiro | Com publicidade ou receitas é obrigatório o plano Pro (custo **a confirmar**). Perguntar antes de mudar de plano |
| Supabase Free | Limites técnicos (ver `CUSTOS.md`); termos de uso comercial **não confirmados** nesta sessão | Ler os termos antes do lançamento |

## Notícias

Só título, fonte, hora, excerto do feed e link (secção 5.9). Cada fonte fica desligada até se lerem os seus termos (`FONTES-NOTICIAS.md`). Fotografias nunca são alojadas por nós.

## Emblemas, fotografias e marcas

- Emblemas e fotos só com direito de uso. Alternativas próprias: **escudo genérico com as iniciais** e **silhueta**.
- Nomes de clubes e competições usam-se de forma descritiva. Evitamos nomes de patrocinadores nas competições (ex.: não escrevemos o patrocinador de apostas da Liga): coerente com a regra de não fazer publicidade a apostas.
- O nome «Relvado» é provisório: verificar o registo de marca (INPI e EUIPO) antes de lançar.

## Privacidade (RGPD)

- **Recolha mínima:** email para conta (opcional — favoritos funcionam sem conta), preferências e subscrições push.
- **Sem cookies de rastreio:** estatísticas de uso sem cookies (ex.: contagem agregada no servidor); sem banner de cookies desnecessário.
- **Exportar e apagar conta** a partir do perfil; apagar remove favoritos, preferências, subscrições e anonimiza submissões (mantendo o resultado se já confirmado por outros).
- **Guardado só no dispositivo (sem conta):** tema, fuso, «sem spoilers», favoritos, grupos fechados, ordem das competições e as últimas 8 pesquisas, no armazenamento local do browser. Nada disto sai do dispositivo; o perfil e a caixa de pesquisa têm botões para limpar. O texto pesquisado vai ao nosso servidor para obter resultados, sem identificar quem pesquisa (a política de privacidade deve dizê-lo, e dizer quanto tempo ficam os registos de acesso do alojamento).
- **Política de privacidade e termos de utilização** têm de existir antes do lançamento público.
- **Jogadores amadores:** formulário simples para pedir correção ou remoção dos seus dados.

## Menores (secção 11)

- Competições de formação: **só resultados e classificações de equipas**. Sem perfis, fotos, ratings, datas de nascimento ou comparações de jogadores com menos de 18 anos inseridos pela comunidade.
- Menor numa equipa sénior distrital: no máximo o nome na ficha, e só com base legal confirmada (por omissão, não se mostra).
- Na base de dados: competições com `minors = true` não aceitam fichas de jogador da comunidade (regra aplicada no servidor e com RLS).

## Contribuições da comunidade

- Os termos de utilização têm de dizer que quem submete um resultado nos dá licença para o publicar e corrigir.
- Todas as ações de moderação ficam registadas (`moderation_actions`, `audit_log`).

## Perguntas para o advogado

1. Podemos guardar e mostrar dados da football-data.org e da Highlightly numa app gratuita com publicidade? E com assinatura? O que muda em cada caso?
2. Em Portugal e na UE, que direitos existem sobre calendários e resultados das ligas (direitos de autor ou direito sobre bases de dados)? Precisamos de licença da Liga Portugal ou da FPF para mostrar calendários e resultados?
3. Qual a base legal (RGPD) para publicar nomes e estatísticas de jogadores amadores adultos? E de jogadores profissionais (data de nascimento, nacionalidade)?
4. Que cuidados são obrigatórios com jogadores menores em equipas seniores distritais? Basta não mostrar nada?
5. As associações distritais e a FPF têm direitos sobre os resultados que publicam? Um utilizador pode copiá-los para a app?
6. Mostrar título e excerto de notícias com link para o original é permitido sem acordo com cada jornal? E com publicidade na app?
7. Que texto mínimo precisam os termos de utilização para as submissões da comunidade (licença, responsabilidade por resultados errados)?
8. Registo da marca «Relvado» (ou do nome final): há conflito com marcas existentes?
9. Que responsabilidade temos se um resultado submetido pela comunidade estiver errado e for usado por terceiros?
