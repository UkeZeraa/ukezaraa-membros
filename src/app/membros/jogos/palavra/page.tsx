import type { Metadata } from "next";
import { publicSupabaseConfig } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { timeOnly } from "@/lib/format";
import { WordGame, type WordState } from "./word-game";

export const metadata: Metadata = { title: "Palavra do Oráculo", robots: { index: false } };

export default async function Page() {
  const supabase = await createClient();
  const [{ data: state, error }, { data: board }] = await Promise.all([
    supabase.rpc("mc_word_state"),
    supabase.rpc("mc_word_board"),
  ]);
  const solvers = (board as { username: string; tries: number; finished_at: string }[] | null) ?? [];

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-labelledby="oraculo">
        <h1 id="oraculo" className="text-5xl">Palavra do Oráculo</h1>
        <p className="mt-2 max-w-xl text-nevoa">
          Uma palavra de 5 letras por dia, a mesma para todo o Conselho. Branco: letra no lugar certo. Azul: está na palavra,
          em outro lugar. Escuro: não está. Acentos não contam.
        </p>
        <div className="mt-8">
          {state && !error ? (
            <WordGame sb={publicSupabaseConfig()} initial={state as WordState} />
          ) : (
            <p className="text-nevoa">O oráculo está dormindo. Volte daqui a pouco.</p>
          )}
        </div>
      </section>
      <aside aria-labelledby="hoje">
        <h2 id="hoje" className="text-xl font-bold">Quem já acertou hoje</h2>
        {solvers.length === 0 ? (
          <p className="mt-3 text-nevoa">Ninguém ainda. Seja a primeira pessoa!</p>
        ) : (
          <ol className="mt-3 divide-y divide-veu border-y border-veu">
            {solvers.map((r, i) => (
              <li key={r.username} className="flex justify-between gap-2 py-2">
                <span className="truncate"><span className="mr-2 text-nevoa">{i + 1}.</span>@{r.username}</span>
                <span className="text-nevoa">{r.tries}/6 · {timeOnly(r.finished_at)}</span>
              </li>
            ))}
          </ol>
        )}
      </aside>
    </div>
  );
}
