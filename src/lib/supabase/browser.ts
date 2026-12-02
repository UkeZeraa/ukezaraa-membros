import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/** URL e chave pública (anon) do Supabase, passadas pelo servidor para o navegador. */
export type PublicSupabase = { url: string; key: string };

let client: SupabaseClient | null = null;

/**
 * Cliente do navegador com a sessão de quem está logado (cookies).
 * Só faz o que a RLS e as funções do banco permitem: é o mesmo poder de quem
 * abre o console do navegador, por isso toda regra fica no banco.
 */
export function browserClient(cfg: PublicSupabase): SupabaseClient {
  if (!client) client = createBrowserClient(cfg.url, cfg.key);
  return client;
}

/** Mostra a mensagem do banco só quando é uma das nossas (raise exception). */
export function friendlyError(err: { code?: string; message?: string } | null | undefined): string {
  if (!err) return "";
  if (err.code === "P0001" && err.message) {
    return err.message.charAt(0).toUpperCase() + err.message.slice(1) + (/[.!?]$/.test(err.message) ? "" : ".");
  }
  return "Não deu certo agora. Tente de novo em instantes.";
}
