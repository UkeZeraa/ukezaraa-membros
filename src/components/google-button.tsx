"use client";

import { useState } from "react";
import { browserClient, type PublicSupabase } from "@/lib/supabase/browser";

/** Entrar/criar conta com Google. O Google já confirma o e-mail: não chega e-mail nenhum. */
export function GoogleButton({ sb, next, label = "Continuar com Google" }: { sb: PublicSupabase; next: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    setBusy(true);
    setError("");
    const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/membros";
    const { error: err } = await browserClient(sb).auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/confirmar?next=${encodeURIComponent(safeNext)}`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (err) {
      setBusy(false);
      setError("Não foi possível abrir o Google agora. Tente de novo ou use e-mail e senha.");
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="flex w-full items-center justify-center gap-3 border border-osso/80 bg-osso px-4 py-3 font-bold text-breu transition-transform hover:-translate-y-0.5 disabled:opacity-60"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {busy ? "Abrindo o Google…" : label}
      </button>
      {error && <p role="alert" className="mt-2 border-l-2 border-fome bg-fome/10 px-3 py-2 text-sm">{error}</p>}
    </div>
  );
}

export function OrDivider() {
  return (
    <div className="my-6 flex items-center gap-3 font-mono text-xs uppercase tracking-[0.15em] text-nevoa" aria-hidden="true">
      <span className="h-px flex-1 bg-veu" />
      ou com e-mail
      <span className="h-px flex-1 bg-veu" />
    </div>
  );
}
