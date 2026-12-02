"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserClient, friendlyError, type PublicSupabase } from "@/lib/supabase/browser";

export function QuizLobbyActions({ sb }: { sb: PublicSupabase }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    const { data, error: err } = await browserClient(sb).rpc("mc_quiz_create");
    if (err || typeof data !== "string") {
      setBusy(false);
      setError(friendlyError(err));
      return;
    }
    router.push(`/membros/jogos/quiz/${data}`);
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.trim().replace(/^#/, "").toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(clean)) {
      setError("O código tem 6 letras e números, como K7Q2MX.");
      return;
    }
    router.push(`/membros/jogos/quiz/${clean}`);
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={create} disabled={busy} className="btn btn-primary">
        {busy ? "Abrindo…" : "Criar partida"}
      </button>
      <form onSubmit={join} className="flex max-w-sm gap-2">
        <label htmlFor="code" className="sr-only">Código da partida</label>
        <input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Código, ex.: K7Q2MX"
          maxLength={7}
          autoComplete="off"
          className="field uppercase"
        />
        <button type="submit" className="btn btn-ghost">Entrar</button>
      </form>
      {error && <p role="alert" className="border-l-2 border-fome bg-fome/10 px-3 py-2 text-sm">{error}</p>}
    </div>
  );
}
