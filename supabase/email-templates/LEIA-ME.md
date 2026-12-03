# E-mails com a cara do Conselho

Por padrão o Supabase envia os e-mails como **"Supabase Auth"**, em inglês e com limite de poucos e-mails por hora.
Estes modelos trocam isso por e-mails do **Conselho UkeZaraa**, em português e com o visual do site.

## 1. Remetente próprio (SMTP)

Supabase → **Authentication → Emails → SMTP Settings** → ligue **Enable custom SMTP**.

**Opção recomendada: Resend com seu domínio** (grátis até 3.000 e-mails/mês)
1. Crie a conta em resend.com → **Domains → Add domain** → use um subdomínio, ex.: `mail.ukezaraa.com.br`.
2. Copie os registros DNS que o Resend mostrar (SPF, DKIM) para onde o domínio está (Registro.br, Cloudflare...). Espere ficar *Verified*.
3. **API Keys → Create** (permissão *Sending access*).
4. No Supabase:
   - Sender email: `conselho@mail.ukezaraa.com.br`
   - Sender name: `Conselho UkeZaraa`
   - Host: `smtp.resend.com` · Port: `465` · Username: `resend` · Password: a API key do Resend

**Sem domínio ainda? Gmail** (até ~500 e-mails/dia)
1. Crie um Gmail só para isso (ex.: `conselho.ukezaraa@gmail.com`) e ative a verificação em duas etapas.
2. Conta Google → Segurança → **Senhas de app** → gere uma.
3. No Supabase: Host `smtp.gmail.com` · Port `465` · Username: o Gmail · Password: a senha de app · Sender name: `Conselho UkeZaraa`.

Domínio próprio passa mais credibilidade e cai menos no spam. Um `.com.br` custa cerca de R$ 40 por ano no Registro.br.

## 2. Modelos

Supabase → **Authentication → Emails → Templates**. Em cada um, troque o assunto e cole o HTML do arquivo:

| Modelo no Supabase | Assunto | Arquivo |
|---|---|---|
| Confirm signup | `Confirme sua conta no Conselho UkeZaraa` | `confirmar-cadastro.html` |
| Reset password | `Crie uma senha nova` | `recuperar-senha.html` |
| Change email address | `Confirme seu novo e-mail` | `trocar-email.html` |
| Magic link | `Seu link de acesso ao Conselho` | `link-magico.html` |

Os links usam `{{ .SiteURL }}`, então confira em **Authentication → URL Configuration** se o *Site URL* é o endereço do site (ex.: `https://conselho.ukezaraa.com.br`, sem barra no final).
O link vai direto para `/auth/confirmar` do próprio site: funciona mesmo se a pessoa abrir o e-mail em outro aparelho.

## 3. Teste
Crie uma conta de teste pelo site. O e-mail deve chegar como **Conselho UkeZaraa**, em português, e o botão deve abrir o site já logado.
