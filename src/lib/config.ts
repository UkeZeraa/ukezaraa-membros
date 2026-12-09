/**
 * Leitura central das variáveis de ambiente.
 * Aceita os nomes que a integração Supabase da Vercel cria e os nomes do .env.example.
 * Nunca lança erro: quem chama decide o que fazer se faltar algo.
 */

function first(...values: (string | undefined)[]): string {
  for (const v of values) {
    if (v && v.trim() !== "") return v.trim();
  }
  return "";
}

export function supabaseUrl(): string {
  return first(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_URL).replace(/\/+$/, "");
}

export function supabaseAnonKey(): string {
  return first(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.SUPABASE_PUBLISHABLE_KEY,
  );
}

export function supabaseServiceKey(): string {
  return first(process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.SUPABASE_SECRET_KEY);
}

export function siteUrl(): string {
  const explicit = first(process.env.NEXT_PUBLIC_SITE_URL);
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = first(process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL);
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

/** O que o navegador pode saber do Supabase (a chave anon é pública por natureza). */
export function publicSupabaseConfig(): { url: string; key: string } {
  return { url: supabaseUrl(), key: supabaseAnonKey() };
}

/**
 * ID do cliente OAuth do Google (é público por natureza). Com ele, o login usa o botão
 * oficial do Google dentro do site: a janela mostra o endereço do site, não o do Supabase.
 */
export function googleClientId(): string {
  const id = first(process.env.GOOGLE_CLIENT_ID, process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
  return /^[\w.-]+\.apps\.googleusercontent\.com$/.test(id) ? id : "";
}

/** "Entrar com Google" aparece com GOOGLE_CLIENT_ID (recomendado) ou GOOGLE_LOGIN=on (pelo Supabase). */
export function googleLoginEnabled(): boolean {
  return googleClientId() !== "" || (process.env.GOOGLE_LOGIN ?? "").trim().toLowerCase() === "on";
}

export function isSupabaseConfigured(): boolean {
  return /^https?:\/\//.test(supabaseUrl()) && supabaseAnonKey() !== "";
}

export type ConfigCheck = { name: string; ok: boolean; required: boolean; help: string };

/** Lista do que está configurado (só nomes e sim/não, nunca valores). */
export function configReport(): ConfigCheck[] {
  const isProd = process.env.NODE_ENV === "production";
  return [
    {
      name: "NEXT_PUBLIC_SUPABASE_URL",
      ok: /^https?:\/\//.test(supabaseUrl()),
      required: true,
      help: "Supabase → Project Settings → API → Project URL",
    },
    {
      name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ok: supabaseAnonKey() !== "",
      required: true,
      help: "Supabase → Project Settings → API → chave anon ou publishable",
    },
    {
      name: "SUPABASE_SERVICE_ROLE_KEY",
      ok: supabaseServiceKey() !== "",
      required: true,
      help: "Supabase → Project Settings → API → chave service_role ou secret",
    },
    {
      name: "NEXT_PUBLIC_SITE_URL",
      ok: first(process.env.NEXT_PUBLIC_SITE_URL) !== "",
      required: false,
      help: "Endereço do site, sem barra no final. Sem ela, usamos o endereço da Vercel.",
    },
    {
      name: "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
      ok: first(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) !== "",
      required: isProd,
      help: "Cloudflare → Turnstile → Site Key. Sem ela ninguém consegue entrar nem se cadastrar em produção.",
    },
    {
      name: "TURNSTILE_SECRET_KEY",
      ok: first(process.env.TURNSTILE_SECRET_KEY) !== "" || process.env.CAPTCHA_MODE === "supabase",
      required: isProd,
      help: "Cloudflare → Turnstile → Secret Key (dispensável com CAPTCHA_MODE=supabase)",
    },
    {
      name: "GOOGLE_CLIENT_ID",
      ok: googleClientId() !== "",
      required: false,
      help: "Google Cloud → Credenciais → ID do cliente OAuth (termina em .apps.googleusercontent.com). Liga o botão Fazer login com o Google.",
    },
    {
      name: "HUB_SYNC_SECRET",
      ok: (process.env.HUB_SYNC_SECRET ?? "").trim().length >= 32,
      required: false,
      help: "Segredo compartilhado com o UkeZaraa Hub (openssl rand -hex 32). Sem ele, os episódios do Instagram não chegam ao site.",
    },
    {
      name: "MERCADOPAGO_ACCESS_TOKEN",
      ok: first(process.env.MERCADOPAGO_ACCESS_TOKEN) !== "",
      required: false,
      help: "Mercado Pago → Credenciais de produção. Sem ela o Pix não é gerado.",
    },
    {
      name: "MERCADOPAGO_WEBHOOK_SECRET",
      ok: first(process.env.MERCADOPAGO_WEBHOOK_SECRET) !== "",
      required: false,
      help: "Mercado Pago → Webhooks → Assinatura secreta. Sem ela o plano não libera sozinho.",
    },
  ];
}
