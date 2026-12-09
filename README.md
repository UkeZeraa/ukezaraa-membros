# Conselho UkeZaraa · Centro de Membros

Site dos apoiadores do canal UkeZaraa. Os membros votam no rumo dos episódios, acompanham metas e crescimento do canal, mandam ideias e roteiros (com o @ nos créditos quando a ideia entra na história) e, apoiando com Pix, assistem antes e têm voto com mais peso.

**Stack:** Next.js 16 (App Router) · Supabase (Postgres + Auth) · Mercado Pago (Pix) · Cloudflare Turnstile · Vercel.

## O que tem

| Área | O que faz |
|---|---|
| Visual | Mangá em preto e branco com a "janela do Sistema" dos animes. Troca de página com faixa diagonal, títulos que entram palavra por palavra, quadros que aparecem ao rolar, números que contam. Quem pede "menos movimento" no celular recebe o site parado. |
| **O Sistema** | Botão fixo no canto: janela de status (nível, influência, sequência de dias), **missões diárias** com recompensa, avisos com efeito de digitação, dica de cada página na primeira visita e tela de **LEVEL UP**. |
| **Leitor** (`/historias`, `/ler/...`) | Histórias → capítulos → quadros. Quadro pode ser vídeo (toca sozinho e sem som quando aparece), foto, post/Reels do Instagram ou YouTube, com efeito (zoom, tremor, flash, deslizar) e balão de narração. Barra de leitura, reações, "continuar lendo". Capítulo grátis, antecipado para apoiador ou exclusivo. Visitante sem conta lê os grátis. |
| **Episódios** (`/episodios`) | Todo vídeo publicado no Instagram chega pelo **UkeZaraa Hub**, com visualizações, curtidas e comentários. Cada episódio mostra a votação do site, a do Instagram (comentários A/B) e **quanto o site pesa na decisão**. |
| Página inicial | Votação em tela de duelo (VS) com o resultado combinado site + Instagram, últimos episódios, histórias, missões, metas, ranking, diário |
| Cadastro e login | E-mail + senha, confirmação por e-mail, anti-robô, troca de senha |
| Apoiar | 3 planos, Pix com QR code, liberação automática pelo webhook |
| Área do membro | Novidades, vídeos antecipados, chat, jogos, ranking, ideias, perfil |
| Chat | Salas ao vivo (Praça, Teorias, Jogos, Taverna dos apoiadores, Conselho de Roteiro do top 10) com anti-spam e denúncias |
| Jogos | **Arena do Quiz** ao vivo com a galera e **Palavra do Oráculo** diária, pontuação calculada no servidor |
| **Apocalipse Z** (`/zumbi`) | Jogo 3D de zumbi dentro do site (PC e celular). **Ranking de poder** no jogo e em `/membros/ranking`, **Cérebros 🧠** (moeda só para visual, comprada com Pix ou cartão), cosméticos e relíquias raras dos chefes sorteadas no servidor. Compra em `/membros/jogos/zumbi/cerebros`. |
| Influência | Pontos de 30 dias: nível Sábio vota com +1, Oráculo com +2; top 10 entra no Conselho de Roteiro |
| Painel (`/admin`) | **Episódios do Hub** (ligar vídeo à história/parte, esconder, peso do site na decisão), histórias e quadros (envio de vídeo/foto direto do celular), novidades, votações, metas, ideias, membros, denúncias, palavras bloqueadas, perguntas do quiz, palavras do oráculo, ajuste de pontos |

### Publicando um capítulo
1. `/admin` → **Histórias e quadros** → crie a história (uma vez só).
2. **Novo capítulo**: número, título e a data em que o episódio sai no Instagram. Apoiadores leem 24 a 72 horas antes.
3. Na tela do capítulo, **Subir vídeos e fotos** (vários de uma vez, na ordem) ou cole o link do Reels. Escolha o efeito de cada quadro e, se quiser, um texto de narração.
4. **Ver como leitor** para conferir.

## Colocando no ar

### 1. Supabase
1. Crie o projeto (região **South America (São Paulo)**).
2. **SQL Editor** → cole e rode, **nesta ordem**, cada arquivo de `supabase/migrations/`:
   1. `20261202000000_centro_de_membros.sql`
   2. `20261203000000_fase2_comunidade.sql` (chat, jogos, influência)
   3. `20261204000000_fase3_leitor_sistema.sql` (leitor, missões e a pasta `quadros` do Storage)
   4. `20261205000000_login_google.sql` (login com Google)
   5. `20261206000000_apocalipse_z.sql` (jogo Apocalipse Z: ranking, Cérebros, cosméticos e pacotes)
   6. `20261207000000_apocalipse_z_save.sql` (progresso do jogo salvo na conta e temporada semanal)
   7. `20261208000000_hub_episodios.sql` (episódios do UkeZaraa Hub e peso do site na votação)

   Já rodou alguma antes? Rode só as que faltam, na ordem.
   Confira em **Database → Publications → supabase_realtime** se `mc_chat_messages`, `mc_game_rooms` e `mc_game_players` estão marcadas (a migração já faz isso). Sem elas o chat funciona, mas atualiza a cada 15 segundos em vez de na hora.
3. **Authentication → URL Configuration** (sem isso o link do e-mail abre "localhost" e não funciona no celular)
   - Site URL: `https://SEU-DOMINIO` (o endereço do site, ex.: `https://seu-projeto.vercel.app`, sem barra no final)
   - Redirect URLs: adicione `https://SEU-DOMINIO/**`
4. **Authentication → Providers → Email**: deixe *Confirm email* ligado. Senha mínima: 10.
5. **E-mails com remetente "Conselho UkeZaraa"**: siga `supabase/email-templates/LEIA-ME.md` (SMTP próprio + modelos em português). Sem isso os e-mails saem como "Supabase Auth", em inglês, e o limite de envio trava cadastros reais.
6. **Authentication → Attack Protection → CAPTCHA**: escolha Turnstile e cole a *secret key* do passo 2. Depois mude `CAPTCHA_MODE=supabase` na Vercel.
7. Crie sua conta pelo site e depois rode no SQL Editor:
   ```sql
   update public.mc_profiles set role = 'admin' where username = 'SEU_USUARIO';
   ```

### Login com Google (recomendado)
Entrar com Google dispensa o e-mail de confirmação e passa mais confiança. O site usa o **botão oficial do Google dentro do próprio site**: a janela do Google mostra o endereço do site e o nome "Conselho UkeZaraa", e não o endereço do Supabase.

1. **console.cloud.google.com** → crie um projeto → **APIs e serviços → Tela de consentimento OAuth** (ou *Google Auth Platform → Branding*) → público *Externo*.
   - Nome do app: `Conselho UkeZaraa` · e-mail de suporte · logo do canal
   - Página inicial: `https://SEU-DOMINIO` · Política de privacidade: `https://SEU-DOMINIO/termos`
   - Domínios autorizados: o domínio do site
   - Publique o app (*Em produção*). Para o nome e a logo aparecerem na janela, peça a verificação da marca (grátis, leva alguns dias).
2. **Credenciais → Criar credenciais → ID do cliente OAuth** → *Aplicativo da Web*.
   - Origens JavaScript autorizadas: `https://SEU-DOMINIO` (e `http://localhost:3000` se for testar no computador)
   - URIs de redirecionamento: `https://SEU-PROJETO.supabase.co/auth/v1/callback`
   - Copie o **ID do cliente** e a **chave secreta**.
3. Supabase → **Authentication → Sign In / Providers → Google** → ligue, cole o *Client ID* (também no campo *Authorized Client IDs*, se aparecer) e a *Client Secret* → salve. Deixe *Skip nonce check* desligado.
4. Vercel → Environment Variables → `GOOGLE_CLIENT_ID` = o ID do cliente (termina em `.apps.googleusercontent.com`) → Redeploy sem cache.

Na primeira entrada pelo Google a pessoa passa por `/bem-vindo`: escolhe o @ e o nome que aparecem no site e aceita os termos. O nome real e o e-mail da conta Google não ficam públicos.

### 2. Cloudflare Turnstile
Painel Cloudflare → **Turnstile → Add widget** → domínio do site → modo *Managed*. Copie *Site Key* e *Secret Key*.

### 3. Mercado Pago
1. **Suas integrações → Criar aplicação** (pagamentos online, Checkout Transparente / API).
2. **Credenciais de produção** → copie o *Access Token*.
3. **Webhooks → Configurar notificações** → URL `https://SEU-DOMINIO/api/webhooks/mercadopago`, evento **Pagamentos**. Copie a **assinatura secreta**.
4. Tenha uma chave Pix cadastrada na conta do Mercado Pago.
5. **Cartão (Cérebros):** usa o *Checkout Pro* com o mesmo Access Token e o mesmo webhook — nada novo para configurar.
   O número do cartão é digitado na página do Mercado Pago, nunca no site. Para testar, use as credenciais e os
   cartões de teste do Mercado Pago antes de ligar as de produção.

### 4. GitHub + Vercel
1. Crie o repositório e suba esta pasta (`git remote add origin ... && git push -u origin main`).
2. Vercel → **Add New Project** → importe o repo.
3. Em **Environment Variables**, preencha tudo do `.env.example`, com o ambiente **Production** marcado. A `SUPABASE_SERVICE_ROLE_KEY` só existe na Vercel, nunca no código.
   Se você ligou o Supabase pela integração da Vercel, os nomes que ela cria (`SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` etc.) também funcionam.
4. Deploy e aponte o domínio. O `vercel.json` já força o preset Next.js.
5. Se faltar alguma variável, o site mostra a página **/configurar** dizendo qual é, em vez de dar erro 500. Depois que o Supabase estiver configurado, essa página só abre para admin.
6. Mudou alguma variável `NEXT_PUBLIC_`? Faça **Redeploy** desmarcando *Use existing Build Cache*.

### Rodando local
```bash
cp .env.example .env.local   # preencha
npm install
npm run dev
```
Sem `NEXT_PUBLIC_TURNSTILE_SITE_KEY` o anti-robô fica desligado, mas só fora de produção.

## Apocalipse Z (o jogo)

- Os arquivos do jogo ficam em `public/zumbi/` e vêm do repositório do jogo (pasta `zumbi/`). Para atualizar, copie a
  pasta inteira por cima, **menos** `tools/`, `assets/` e `NOTAS-DE-VERSAO.md`.
- Endereço: `https://SEU-DOMINIO/zumbi` (ou `/jogo`). Qualquer pessoa joga; ranking, Cérebros e relíquias pedem login.
- O jogo não passa pelo `proxy.ts`: a CSP dele está no `next.config.ts` (o hash do importmap é calculado no build).
- API usada pelo jogo: `/api/zumbi/eu`, `/save`, `/perfil`, `/raid/inicio`, `/raid/fim`, `/ranking` e `/loja`.
- **Progresso na conta:** com login, o save do jogo vai para `zz_saves` alguns segundos depois de cada mudança e no fim de
  cada raid. Em outro aparelho ele baixa sozinho; se os dois aparelhos mudaram, o jogo pergunta qual manter (cada gravação
  leva a versão, então um aparelho nunca apaga o progresso do outro sem perguntar). Sem internet, continua salvando no aparelho.
- **Temporada semanal:** `zz_ranking_semana` soma só raids conferidas desta semana (sem as suspeitas) e zera segunda 00:00
  de Brasília. Aparece no jogo (Ranking → Esta semana), em `/membros/jogos` e em `/membros/ranking`.
- Preços: tabela `zz_credit_packs` (pacotes) e `zz_cosmetics` (itens). Mude pelo SQL Editor; o jogo mostra o preço
  dele, mas quem vale é o do banco. Dar Cérebros a alguém (prêmio, suporte):
  ```sql
  select public.zz_credit((select id from public.mc_profiles where username = 'USUARIO'), 100, 'admin', 'motivo');
  ```

## UkeZaraa Hub (episódios, métricas e votação)

- O Hub manda os vídeos publicados para `POST /api/webhooks/hub` com `Authorization: Bearer HUB_SYNC_SECRET`.
  O contrato completo (campos, quando chamar, resposta) está em [HUB-INTEGRACAO.md](./HUB-INTEGRACAO.md).
- Vídeo do Instagram com enquete A/B vira votação no site sozinho: o mais novo (até 72 h) abre e fecha a anterior.
- **Decisão final** = `peso do site × % no site + (100 − peso) × % no Instagram`. Peso padrão 50%, ajustável por votação
  em `/admin/hub` ou `/admin/votacoes`. A conta fica em `src/lib/decision.ts`.
- Vídeos sem história: ligue em `/admin/hub` (um por um ou todos de uma vez). A parte vem do título ("Parte 31") e liga o
  episódio ao capítulo de mesmo número no leitor.

## Segurança
Veja [SEGURANCA.md](./SEGURANCA.md).

## Ideias para depois
- Puxar seguidores do Hub automaticamente para as metas e o gráfico de crescimento.
- Conquistas (insígnias) no perfil e missões semanais.
- Notificação por e-mail quando sai capítulo novo.
