# O que mudou: Apocalipse Z no site (v5)

## Para colocar no ar (nesta ordem)

1. **Supabase → SQL Editor:** rode, nesta ordem, `supabase/migrations/20261206000000_apocalipse_z.sql` e
   `supabase/migrations/20261207000000_apocalipse_z_save.sql` (os anteriores já estão rodados).
2. **GitHub/Vercel:** suba esta versão do site. Nenhuma variável nova na Vercel — usa o mesmo `MERCADOPAGO_ACCESS_TOKEN`
   e o mesmo webhook do Pix.
3. **Teste:** abra `/zumbi`, entre na conta, jogue uma raid até o fim e veja o seu nome em `/membros/ranking`.
   Compre o pacote mais barato com Pix e depois com cartão (dá para estornar pelo painel do Mercado Pago).

## Novo na v5
- **Progresso salvo na conta** (`zz_saves`, `/api/zumbi/save`): joga no celular e continua no PC; pergunta qual manter se os dois mudarem.
- **Temporada semanal** com recordes da semana (mais abates, mais chefes, maior onda na Sobrevivência), no jogo e no site.
- Testes: `testes-locais-postgres/06_testes_save.sql`.

## Arquivos novos

- `public/zumbi/` — o jogo (cópia da pasta `zumbi/` do repositório do jogo)
- `supabase/migrations/20261206000000_apocalipse_z.sql` — ranking, carteira, extrato, pacotes, cosméticos, relíquias
- `testes-locais-postgres/05_testes_zumbi.sql` — 40+ testes de ataque da economia (todos passando)
- `src/lib/zumbi.ts` — regras do servidor (limites, poder, sorteio de relíquias)
- `src/app/api/zumbi/*` — API do jogo: `eu`, `perfil`, `raid/inicio`, `raid/fim`, `ranking`, `loja`
- `src/app/membros/jogos/zumbi/` — ranking (componente), página de Cérebros e página de pagamento (Pix e cartão)

## Arquivos alterados

- `next.config.ts` — CSP própria do jogo e atalhos `/zumbi` e `/jogo`
- `src/proxy.ts` — o jogo fica fora do proxy; `form-action` libera o checkout do Mercado Pago
- `src/lib/mercadopago.ts` — checkout de cartão (Checkout Pro) e busca por referência
- `src/lib/payments.ts` — pacote de Cérebros, várias tentativas no cartão, estorno de Cérebros
- `src/app/api/pix/[id]/route.ts` — confere o cartão se o webhook atrasar
- `src/app/membros/jogos/page.tsx` — card do jogo com saldo e top 5
- `src/app/membros/ranking/page.tsx` — ranking de poder completo (top 50)
- `src/app/admin/page.tsx`, `src/app/membros/perfil/page.tsx` — mostram compras de Cérebros
- `eslint.config.mjs` — ignora o JavaScript do jogo
- `README.md`, `SEGURANCA.md`, `testes-locais-postgres/LEIA-ME.md`

Verificado: `npm run lint`, `tsc` e `npm run build` sem erros; todos os testes SQL (01 a 05) passando;
o jogo abre em `/zumbi` com a CSP ligada e inicia a raid.
