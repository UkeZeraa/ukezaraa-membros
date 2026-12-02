import "server-only";
import { siteUrl, supabaseAnonKey, supabaseServiceKey, supabaseUrl } from "@/lib/config";

function required(name: string, value: string): string {
  if (!value) {
    throw new Error(`Variável de ambiente ausente: ${name}`);
  }
  return value;
}

export const env = {
  get siteUrl() {
    return siteUrl();
  },
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl());
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY", supabaseAnonKey());
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY", supabaseServiceKey());
  },
  get turnstileSecret() {
    return (process.env.TURNSTILE_SECRET_KEY ?? "").trim();
  },
  /** "supabase" quando o CAPTCHA estiver ligado no painel do Supabase (recomendado). */
  get captchaMode(): "supabase" | "server" {
    return process.env.CAPTCHA_MODE?.trim() === "supabase" ? "supabase" : "server";
  },
  get mercadoPagoAccessToken() {
    return required("MERCADOPAGO_ACCESS_TOKEN", (process.env.MERCADOPAGO_ACCESS_TOKEN ?? "").trim());
  },
  get mercadoPagoWebhookSecret() {
    return required("MERCADOPAGO_WEBHOOK_SECRET", (process.env.MERCADOPAGO_WEBHOOK_SECRET ?? "").trim());
  },
};
