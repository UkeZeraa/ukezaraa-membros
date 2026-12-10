# Segurança do Conselho UkeZaraa

Nenhum site é impossível de atacar. O objetivo aqui é que um ataque seja caro, barulhento e pare numa camada antes de chegar nos dados. Estas são as camadas que já estão no código e as que você liga nos painéis.

## Camadas que já estão no código

| Ameaça | Proteção |
|---|---|
| **Invasão do banco** (ler ou alterar dados de outros) | RLS em todas as tabelas. Tudo começa fechado (`revoke all`) e só abre o que precisa. Usuário comum não consegue mudar o próprio cargo, bloqueio, plano, pagamento nem voto direto. Testado contra esses ataques num Postgres local antes da entrega. |
| **Fraude de pagamento** | O webhook confere a assinatura HMAC do Mercado Pago, ignora o corpo da notificação e busca o pagamento na API oficial. Valor, moeda e referência precisam bater. Liberação idempotente (o mesmo Pix não soma duas vezes). Estorno ou chargeback encerra o plano. |
| **Votos falsos** | Voto só por função do banco: exige login, e-mail confirmado, votação aberta e conta não bloqueada. Peso vem do plano, calculado no banco. Um voto por conta por votação. |
| **Spam de contas (robôs)** | Cloudflare Turnstile, campo-armadilha invisível, bloqueio de e-mail descartável, confirmação de e-mail obrigatória, limite de 4 cadastros por IP por hora e 300 no total por hora. |
| **Força bruta no login** | Limite por IP (10 a cada 10 min) e por e-mail (6 a cada 15 min), mensagem genérica de erro, anti-robô. |
| **Spam de ideias** | Limite por 10 min no servidor e limite diário no próprio banco (3 sem plano, 6 a 20 com plano). |
| **CSRF** | Todo POST precisa vir da origem do próprio site (checado no proxy) além da proteção nativa do Next. |
| **XSS e clickjacking** | CSP com nonce por requisição e `strict-dynamic`, `frame-ancestors 'none'`, textos sempre renderizados como texto puro, vídeos só de YouTube, Vimeo e Drive. |
| **Redirecionamento malicioso** | Parâmetro `next` só aceita caminhos internos. |
| **Integração com o Hub** | `/api/webhooks/hub` só aceita `Authorization: Bearer HUB_SYNC_SECRET` (mínimo 32 caracteres, comparado em tempo constante), com limite de 120 chamadas por minuto e corpo de até 200 vídeos. Cada campo é validado (links só https, números não negativos, 2 opções A/B). Só o servidor grava vídeos, métricas e votos do Instagram; visitante e membro só leem, e não veem colunas internas (`hub_id`, `hidden`). Testes em `testes-locais-postgres/07_testes_hub.sql`. |
| **Rastreabilidade** | `mc_audit_log` registra cadastros, falhas de login, webhooks recusados, pagamentos e toda ação do painel, com IP. Aparece em `/admin`. |
| **Contas banidas** | Bloqueio derruba as sessões abertas na hora, some do ranking e perde o chat. |
| **Spam no chat** | Tudo no banco: conta precisa de e-mail confirmado e 10 minutos de vida, modo lento por sala, 12 mensagens/minuto, mensagem repetida barrada, links e e-mails bloqueados (golpe), palavrões com acento ou número no lugar de letra, CAIXA ALTA vira minúscula. 3 denúncias de contas com mais de 24h escondem a mensagem. Silenciar e remover direto do chat ou do painel. |
| **Trapaça nos jogos** | O jogo manda só a jogada. O relógio, o gabarito, a palavra do dia e a pontuação ficam no banco; a pergunta só aparece quando a rodada começa e o placar não entrega quem acertou antes do tempo. |
| **Farmar influência** | Pontos só para contas com e-mail confirmado e mais de 24h, teto de 90 pontos de jogo por dia, quiz só pontua com 2+ jogadores, cada conquista conta uma vez, missão só é resgatada se foi cumprida de verdade. O painel mostra tudo e permite tirar pontos. |
| **Cérebros falsos (Apocalipse Z)** | Saldo só muda por função do banco: crédito apenas com pagamento aprovado (mesma conferência de valor/moeda/referência do Pix) ou ajuste de admin. Carteira, extrato, inventário e ranking são só leitura para o membro. A compra confere preço e saldo no banco com a carteira travada. Estorno/chargeback retira os Cérebros (saldo negativo bloqueia a loja). Todo movimento fica em `zz_ledger`. |
| **Trapaça no ranking do Apocalipse Z** | O jogo roda no navegador, então os números dele não são confiáveis: cada raid precisa de um bilhete do servidor de uso único, e abates, ondas e chefes são limitados pelo tempo real que passou. Relíquias são sorteadas no servidor. Raids absurdas ficam marcadas no `mc_audit_log` (`zumbi.raid_suspeita`). Nível e armas vêm do save local (com teto); quem trapacear dá para zerar com `delete from zz_players where user_id = ...`. |
| **Save do jogo na conta** | Só o dono lê o próprio save; gravar passa pela API (login, limite de 150 KB, 30 gravações/min, formato conferido) e por uma função do banco com controle de versão, para um aparelho não apagar o progresso de outro. O nível e as armas do ranking passam a vir do save guardado na conta. |
| **Conteúdo pago vazando** | Quadros de capítulo trancado não saem do banco para quem não pode ler (nem pela API). Arquivos ficam com nome aleatório e o envio só é possível com link assinado gerado pelo painel. |

## Camadas para ligar nos painéis

### DDoS (derrubar o site com tráfego)
DDoS não se resolve no código, se resolve na borda da rede.
1. **Vercel** já mitiga DDoS de rede automaticamente em todos os planos.
2. **Vercel → Firewall**: crie regras de *rate limit* para `/entrar`, `/cadastrar`, `/recuperar` e `/api/*`. Se for atacado, ligue o **Attack Challenge Mode** (um clique).
3. Opcional e mais forte: coloque o domínio no **Cloudflare** com proxy ligado (nuvem laranja), ative *Bot Fight Mode* e regras WAF. Nesse caso defina `TRUST_CLOUDFLARE=true` na Vercel.

### Supabase
- CAPTCHA (Turnstile) em **Attack Protection** e `CAPTCHA_MODE=supabase`. Sem isso, um robô pode chamar a API de cadastro do Supabase direto, pulando o site.
- **Leaked password protection** (plano Pro): recusa senhas que já vazaram na internet.
- Revise **Authentication → Rate Limits** (e-mails por hora, logins por IP).
- Nunca coloque a `service_role` em código, print ou mensagem. Se vazar, gere outra em *Project Settings → API*.

### Suas contas (o ataque mais comum de verdade)
Ative verificação em duas etapas no **GitHub, Vercel, Supabase, Mercado Pago, Cloudflare e no e-mail** ligado a eles. Quem entra numa dessas contas entra em tudo, sem precisar atacar o site.

## Checklist antes de divulgar
- [ ] Migração rodada e você marcado como admin
- [ ] Confirmação de e-mail ligada e SMTP próprio configurado
- [ ] CAPTCHA no Supabase + `CAPTCHA_MODE=supabase`
- [ ] Webhook do Mercado Pago com a assinatura secreta na Vercel
- [ ] Pix de teste de R$ 5 pago e plano liberado sozinho
- [ ] Regras de rate limit no Firewall da Vercel
- [ ] Migrações 2 e 3 rodadas, pasta `quadros` aparecendo em Storage
- [ ] Trocar as perguntas de exemplo do quiz por perguntas das suas histórias (painel → Jogos e pontos)
- [ ] 2FA em todas as contas acima
