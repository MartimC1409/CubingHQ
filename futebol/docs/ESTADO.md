# Estado do projeto

> Atualizado a 20/12/2026. Lê isto primeiro se estás a continuar o trabalho noutra sessão.

## Onde estamos

| Fase | Estado |
|---|---|
| 0 — Descoberta | **Feita**, com a auditoria preparada mas por correr (faltam as chaves) |
| 1 — Fundações | Por fazer |
| 2 — Liga Portugal de ponta a ponta | Por fazer |
| 3 a 7 | Por fazer |

## Fase 0 — o que existe

- `docs/RESUMO-FASE0.md`: uma página com o que é possível e o que não é.
- `scripts/auditar-cobertura.ts` → `docs/COBERTURA.md` e `docs/cobertura.json`. Testa cada competição com jogos reais, verifica os pressupostos dos adaptadores (forma, penáltis, autogolos, épocas, cabeçalhos de quota) e calcula o nível A–D. **Ainda em modo «sem chaves».**
- `scripts/calcular-custos.ts` → `docs/CUSTOS.md` (terça normal contra sábado cheio, planos e limites).
- `scripts/verificar-feeds.ts` → `docs/FONTES-NOTICIAS.md`. **Nenhum feed verificado** (sem internet nesta sessão).
- `docs/LEGAL.md`, `docs/PARCERIAS.md`, `docs/DECISOES.md`.
- Código: domínio (`src/domain`), adaptadores football-data.org e Highlightly (`src/providers`), cobertura, auditoria e orçamento de pedidos (`src/ingestion`), leitura segura de feeds (`src/lib`).
- 89 testes unitários (`npm test`).

## O que falta na Fase 0 (depende de ti)

1. Chaves `FOOTBALL_DATA_API_KEY` e `HIGHLIGHTLY_API_KEY` em `.env.local` (ver `README.md`).
2. Correr `npm run auditar` num computador com internet e rever `docs/COBERTURA.md`. Se algum pressuposto sair «refutado», corrigir o adaptador indicado na evidência.
3. Correr `npm run verificar-feeds` e ler os termos de cada fonte antes de a ligar.

## Limitações desta sessão (para quem continua)

- A rede bloqueia os sites dos fornecedores, dos jornais, do Supabase e da Vercel. A documentação foi lida por índice de pesquisa: confirmar sempre.
- Não há Docker: os testes de base de dados usam o PostgreSQL 16 local (`/usr/lib/postgresql/16/bin`).

## Comandos

```bash
npm install
npm run verificar     # tipos + lint + testes unitários
npm run auditar       # auditoria de cobertura (precisa das chaves)
npm run custos        # regenera docs/CUSTOS.md
npm run verificar-feeds
```
