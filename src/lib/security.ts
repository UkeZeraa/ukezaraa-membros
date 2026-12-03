import "server-only";
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { siteUrl } from "@/lib/config";

/** IP de quem fez a requisição (a Vercel/Cloudflare preenchem esses cabeçalhos). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  // Só confie no cabeçalho do Cloudflare se o site estiver mesmo atrás dele;
  // caso contrário, qualquer um poderia forjar o IP e fugir do limite.
  if (process.env.TRUST_CLOUDFLARE === "true") {
    const cf = h.get("cf-connecting-ip");
    if (cf) return cf;
  }
  return (
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "desconhecido"
  );
}

/**
 * Limite de requisições guardado no Postgres.
 * Retorna true quando ainda pode; false quando estourou.
 * Se o banco falhar, bloqueia (falha fechada).
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const { data, error } = await createServiceClient().rpc("mc_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}

export async function audit(action: string, opts: { actor?: string | null; target?: string; meta?: Record<string, unknown> } = {}) {
  try {
    await createServiceClient().from("mc_audit_log").insert({
      action,
      actor: opts.actor ?? null,
      target: opts.target ?? null,
      meta: opts.meta ?? {},
      ip: await clientIp(),
    });
  } catch {
    // auditoria nunca derruba a requisição
  }
}

/** Valida o token do Cloudflare Turnstile no servidor. */
export async function verifyTurnstile(token: string | null | undefined, ip: string): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  if (!env.turnstileSecret) {
    // Sem chave configurada só passa em desenvolvimento.
    return process.env.NODE_ENV !== "production";
  }
  try {
    const body = new URLSearchParams({ secret: env.turnstileSecret, response: token, remoteip: ip });
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      cache: "no-store",
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}

/** Domínios de e-mail descartável mais usados para criar contas em massa. */
const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com", "10minutemail.net", "20minutemail.com", "33mail.com", "anonbox.net",
  "burnermail.io", "discard.email", "dispostable.com", "dropmail.me", "emailondeck.com",
  "fakeinbox.com", "getairmail.com", "getnada.com", "guerrillamail.com", "guerrillamail.net",
  "guerrillamailblock.com", "harakirimail.com", "inboxkitten.com", "mailcatch.com", "maildrop.cc",
  "mailinator.com", "mailinator.net", "mailnesia.com", "mailpoof.com", "mintemail.com",
  "moakt.com", "mohmal.com", "mytemp.email", "nada.email", "sharklasers.com", "spam4.me",
  "spamgourmet.com", "temp-mail.io", "temp-mail.org", "tempail.com", "tempmail.dev",
  "tempmail.net", "tempmailo.com", "tempr.email", "throwawaymail.com", "trashmail.com",
  "trashmail.de", "yopmail.com", "yopmail.fr", "yopmail.net", "emailfake.com", "1secmail.com",
  "linshiyouxiang.net", "minuteinbox.com", "tmail.ws", "tmpmail.org", "tmpmail.net",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase().trim();
  if (!domain) return true;
  return DISPOSABLE_DOMAINS.has(domain);
}

/** Só aceita caminhos internos para evitar redirecionamento para sites de fora. */
export function safeNextPath(next: unknown, fallback = "/membros"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/**
 * Endereço público do site para links enviados por e-mail.
 * Usa NEXT_PUBLIC_SITE_URL; se não existir, o domínio pelo qual a pessoa está
 * acessando (nunca "localhost" em produção, que quebra o link no celular).
 */
export async function publicOrigin(): Promise<string> {
  if ((process.env.NEXT_PUBLIC_SITE_URL ?? "").trim()) return siteUrl();
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  if (/^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
    return `${local ? "http" : "https"}://${host}`;
  }
  return siteUrl();
}
