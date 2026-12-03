"use client";

import { useEffect, useRef, useState } from "react";
import { browserClient, type PublicSupabase } from "@/lib/supabase/browser";

type GoogleCredential = { credential?: string };
type GoogleId = {
  initialize: (opts: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
  cancel: () => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

const GSI_SRC = "https://accounts.google.com/gsi/client";

function loadGsi(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
  if (existing) return new Promise((res) => existing.addEventListener("load", () => res(), { once: true }));
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error("gsi"));
    document.head.appendChild(s);
  });
}

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Botão oficial "Fazer login com o Google", dentro do próprio site.
 * O Google mostra o endereço do site (não o do Supabase); o token volta para cá
 * e o Supabase confere a assinatura e o nonce antes de criar a sessão.
 */
export function GoogleIdButton({
  sb,
  clientId,
  next,
  mode = "signin",
}: {
  sb: PublicSupabase;
  clientId: string;
  next: string;
  mode?: "signin" | "signup";
}) {
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "busy" | "failed">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/membros";

    (async () => {
      try {
        await loadGsi();
        const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
        const hashed = await sha256Hex(raw);
        const gid = window.google?.accounts?.id;
        if (cancelled || !gid || !box.current) return;

        gid.initialize({
          client_id: clientId,
          nonce: hashed,
          ux_mode: "popup",
          use_fedcm_for_prompt: true,
          itp_support: true,
          context: mode === "signup" ? "signup" : "signin",
          callback: async ({ credential }: GoogleCredential) => {
            if (!credential) return;
            setStatus("busy");
            setError("");
            const supabase = browserClient(sb);
            const { data, error: err } = await supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce: raw });
            if (err || !data.user) {
              setStatus("ready");
              setError("O Google não confirmou o acesso. Tente de novo ou use e-mail e senha.");
              return;
            }
            const { data: prof } = await supabase.from("mc_profiles").select("onboarded").eq("id", data.user.id).maybeSingle();
            window.location.assign(prof && prof.onboarded === false ? `/bem-vindo?next=${encodeURIComponent(safeNext)}` : safeNext);
          },
        });
        gid.renderButton(box.current, {
          type: "standard",
          theme: "filled_black",
          size: "large",
          shape: "rectangular",
          text: mode === "signup" ? "signup_with" : "continue_with",
          logo_alignment: "center",
          locale: "pt-BR",
          width: Math.min(400, Math.max(220, box.current.clientWidth)),
        });
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("failed");
      }
    })();

    return () => {
      cancelled = true;
      window.google?.accounts?.id?.cancel();
    };
  }, [sb, clientId, next, mode]);

  return (
    <div>
      <div ref={box} className="flex min-h-11 justify-center" aria-busy={status === "loading" || status === "busy"} />
      {status === "loading" && <p className="text-center font-mono text-xs uppercase text-nevoa">Carregando o Google…</p>}
      {status === "busy" && <p role="status" className="mt-2 text-center font-mono text-xs uppercase text-ambar">Conectando ao Conselho…</p>}
      {status === "failed" && (
        <p role="alert" className="mt-2 border-l-2 border-fome bg-fome/10 px-3 py-2 text-sm">
          Não foi possível carregar o login do Google (bloqueador de anúncios?). Use e-mail e senha.
        </p>
      )}
      {error && <p role="alert" className="mt-2 border-l-2 border-fome bg-fome/10 px-3 py-2 text-sm">{error}</p>}
    </div>
  );
}
