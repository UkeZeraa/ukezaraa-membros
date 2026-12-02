"use client";

import { useCallback, useEffect, useState } from "react";
import { browserClient, friendlyError, type PublicSupabase } from "@/lib/supabase/browser";
import { pingSystem } from "@/components/system-hud";

export type WordState = {
  day: string;
  hint: string | null;
  max: number;
  rows: { guess: string; pattern: string }[];
  solved: boolean;
  finished: boolean;
  answer: string | null;
  today: { players: number; solved: number; avg: number | null };
};

const KEYS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const COLOR: Record<string, string> = { C: "#ecebe6", P: "#9fdcff", A: "#1c1c21" };
const TEXT: Record<string, string> = { C: "#08080a", P: "#06141d", A: "#6d6d75" };
const SAY: Record<string, string> = { C: "lugar certo", P: "em outro lugar", A: "não está" };
const EMOJI: Record<string, string> = { C: "⬜", P: "🟦", A: "⬛" };

function strip(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
}

export function WordGame({ sb, initial }: { sb: PublicSupabase; initial: WordState }) {
  const [s, setS] = useState(initial);
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const submit = useCallback(async () => {
    if (busy || s.finished) return;
    if (current.length !== 5) {
      setMsg("A palavra tem 5 letras.");
      return;
    }
    setBusy(true);
    setMsg("");
    const { data, error } = await browserClient(sb).rpc("mc_word_guess", { p_guess: current });
    setBusy(false);
    if (error) {
      setMsg(friendlyError(error));
      return;
    }
    const next = data as WordState;
    setS(next);
    setCurrent("");
    pingSystem();
    if (next.solved) setMsg(`O oráculo se curva! Acertou em ${next.rows.length}. Seus pontos já estão no ranking.`);
    else if (next.finished) setMsg(`Não foi dessa vez. A palavra era ${next.answer?.toUpperCase()}.`);
  }, [busy, current, s.finished, sb]);

  const press = useCallback(
    (key: string) => {
      if (s.finished || busy) return;
      if (key === "ENTER") void submit();
      else if (key === "BACK") setCurrent((c) => c.slice(0, -1));
      else if (/^[a-z]$/.test(key)) setCurrent((c) => (c.length < 5 ? c + key : c));
    },
    [s.finished, busy, submit],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "Enter") press("ENTER");
      else if (e.key === "Backspace") press("BACK");
      else {
        const k = strip(e.key);
        if (k.length === 1) press(k);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  // Melhor cor conhecida de cada letra para pintar o teclado.
  const keyColor = new Map<string, string>();
  for (const r of s.rows) {
    [...r.guess].forEach((ch, i) => {
      const p = r.pattern[i];
      const prev = keyColor.get(ch);
      if (prev === "C" || (prev === "P" && p === "A")) return;
      keyColor.set(ch, p);
    });
  }

  const grid = Array.from({ length: s.max }, (_, i) => {
    if (i < s.rows.length) return { guess: s.rows[i].guess, pattern: s.rows[i].pattern, done: true };
    if (i === s.rows.length && !s.finished) return { guess: current, pattern: "", done: false };
    return { guess: "", pattern: "", done: false };
  });

  async function share() {
    const lines = s.rows.map((r) => [...r.pattern].map((p) => EMOJI[p]).join("")).join("\n");
    const text = `Palavra do Oráculo ${s.day.split("-").reverse().join("/")} · ${s.solved ? s.rows.length : "X"}/6\n${lines}\nConselho UkeZaraa`;
    try {
      await navigator.clipboard.writeText(text);
      setMsg("Resultado copiado (sem a palavra). Cole nos stories ou no chat!");
    } catch {
      setMsg(text);
    }
  }

  return (
    <div className="max-w-md">
      {s.hint && <p className="mb-4 text-nevoa">Dica do oráculo: <span className="text-osso">{s.hint}</span></p>}

      <div className="grid gap-2" role="group" aria-label="Tentativas">
        {grid.map((row, r) => (
          <div key={r} className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }, (_, c) => {
              const ch = row.guess[c] ?? "";
              const p = row.done ? row.pattern[c] : "";
              return (
                <div
                  key={c}
                  aria-label={ch ? `${ch.toUpperCase()}${p ? `, ${SAY[p]}` : ""}` : "vazio"}
                  className="grid aspect-square place-items-center font-display text-3xl font-extrabold uppercase transition-colors duration-500"
                  style={{
                    background: p ? COLOR[p] : "transparent",
                    color: p ? TEXT[p] : "var(--color-osso)",
                    boxShadow: p ? "none" : `inset 0 0 0 2px ${ch ? "var(--color-nevoa)" : "var(--color-veu)"}`,
                  }}
                >
                  {ch}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <p className="mt-4 min-h-7" role="status">{msg}</p>

      {!s.finished ? (
        <div className="mt-2 space-y-2 select-none" aria-label="Teclado">
          {KEYS.map((row, i) => (
            <div key={row} className="flex justify-center gap-1.5">
              {i === 2 && (
                <button type="button" onClick={() => press("ENTER")} disabled={busy} className="bg-osso px-3 py-3 font-mono text-xs font-bold text-breu">
                  ENVIAR
                </button>
              )}
              {[...row].map((k) => {
                const p = keyColor.get(k.toLowerCase());
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => press(k.toLowerCase())}
                    className="min-w-0 flex-1 py-3 font-bold"
                    style={{
                      background: p ? COLOR[p] : "#2a2a30",
                      color: p ? TEXT[p] : "var(--color-osso)",
                      opacity: p === "A" ? 0.5 : 1,
                      maxWidth: "2.6rem",
                    }}
                  >
                    {k}
                  </button>
                );
              })}
              {i === 2 && (
                <button type="button" onClick={() => press("BACK")} aria-label="Apagar letra" className="bg-veu px-3 py-3 font-bold">
                  ⌫
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2 space-y-4">
          <p className="text-xl">
            A palavra de hoje era <span className="font-extrabold uppercase text-ambar">{s.answer}</span>.
          </p>
          <p className="text-nevoa">
            Hoje: {s.today.players} jogaram, {s.today.solved} acertaram{s.today.avg ? `, média de ${s.today.avg} tentativas` : ""}.
            Uma nova palavra aparece à meia-noite (horário de Brasília).
          </p>
          <button type="button" onClick={share} className="btn btn-primary">Copiar resultado</button>
        </div>
      )}
    </div>
  );
}
