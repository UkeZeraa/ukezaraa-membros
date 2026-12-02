# Conselho UkeZaraa · Centro de Membros

Site dos apoiadores do canal UkeZaraa. Os membros votam no rumo dos episódios, acompanham metas e crescimento do canal, mandam ideias e roteiros (com o @ nos créditos quando a ideia entra na história) e, apoiando com Pix, assistem antes e têm voto com mais peso.

**Stack:** Next.js 16 (App Router) · Supabase (Postgres + Auth) · Mercado Pago (Pix) · Cloudflare Turnstile · Vercel.

## O que tem

| Área | O que faz |
|---|---|
| Visual | Mangá em preto e branco com a "janela do Sistema" dos animes. Troca de página com faixa diagonal, títulos que entram palavra por palavra, quadros que aparecem ao rolar, números que contam. Quem pede "menos movimento" no celular recebe o site parado. |
| **O Sistema** | Botão fixo no canto: janela de status (nível, influência, sequência de dias), **missões diárias** com recompensa, avisos com efeito de digitação, dica de cada página na primeira visita e tela de **LEVEL UP**. |
| **Leitor** (`/historias`, `/ler/...`) | Histórias → capítulos → quadros. Quadro pode ser vídeo (toca sozinho e sem som quando aparece), foto, post/Reels do Instagram ou YouTube, com efeito (zoom, tremor, flash, deslizar) e balão de narração. Barra de leitura, reações, "continuar lendo". Capítulo grátis, antecipado para apoiador ou exclusivo. Visitante sem conta lê os grátis. |
| Página inicial | Votação em tela de duelo (VS), histórias, missões, metas, ranking, diário |
| Cadastro e login | E-mail + senha, confirmação por e-mail, anti-robô, troca de senha |
| Apoiar | 3 planos, Pix com QR code, liberação automática pelo webhook |
| Área do membro | Novidades, vídeos antecipados, chat, jogos, ranking, ideias, perfil |
| Chat | Salas ao vivo (Praça, Teorias, Jogos, Taverna dos apoiadores, Conselho de Roteiro do top 10) com anti-spam e denúncias |
| Jogos | **Arena do Quiz** ao vivo com a galera e **Palavra do Oráculo** diária, pontuação calculada no servidor |
| Influência | Pontos de 30 dias: nível Sábio vota com +1, Oráculo com +2; top 10 entra no Conselho de Roteiro |
| Painel (`/admin`) | Histórias e quadros (envio de vídeo/foto direto do celular), novidades, votações, metas, ideias, membros, denúncias, palavras bloqueadas, perguntas do quiz, palavras do oráculo, ajuste de pontos |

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

   Já rodou a fase 1 antes? Rode só a 2 e a 3.
   Confira em **Database → Publications → supabase_realtime** se `mc_chat_messages`, `mc_game_rooms` e `mc_game_players` estão marcadas (a migração já faz isso). Sem elas o chat funciona, mas atualiza a cada 15 segundos em vez de na hora.
3. **Authentication → URL Configuration**
   - Site URL: `https://SEU-DOMINIO`
   - Redirect URLs: `https://SEU-DOMINIO/auth/confirmar`
4. **Authentication → Providers → Email**: deixe *Confirm email* ligado. Senha mínima: 10.
5. **Authentication → SMTP**: configure um SMTP próprio (Resend, Brevo etc). O e-mail padrão do Supabase manda pouquíssimos e-mails por hora e vai travar cadastros reais.
6. **Authentication → Attack Protection → CAPTCHA**: escolha Turnstile e cole a *secret key* do passo 2. Depois mude `CAPTCHA_MODE=supabase` na Vercel.
7. Crie sua conta pelo site e depois rode no SQL Editor:
   ```sql
   update public.mc_profiles set role = 'admin' where username = 'SEU_USUARIO';
   ```

### 2. Cloudflare Turnstile
Painel Cloudflare → **Turnstile → Add widget** → domínio do site → modo *Managed*. Copie *Site Key* e *Secret Key*.

### 3. Mercado Pago
1. **Suas integrações → Criar aplicação** (pagamentos online, Checkout Transparente / API).
2. **Credenciais de produção** → copie o *Access Token*.
3. **Webhooks → Configurar notificações** → URL `https://SEU-DOMINIO/api/webhooks/mercadopago`, evento **Pagamentos**. Copie a **assinatura secreta**.
4. Tenha uma chave Pix cadastrada na conta do Mercado Pago.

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

## Segurança
Veja [SEGURANCA.md](./SEGURANCA.md).

## Ideias para depois
- Integração com o UkeZaraa Hub/Jarvis: puxar seguidores e votos do Instagram automaticamente para as metas e a votação.
- Conquistas (insígnias) no perfil e missões semanais.
- Notificação por e-mail quando sai capítulo novo.
