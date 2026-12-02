import { createServiceClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { addWords, adjustPoints, createQuestion, deleteQuestion, toggleQuestion, toggleWord } from "../community-actions";
import { Field, Flash } from "../flash";

type Question = { id: string; prompt: string; options: string[]; correct: number; topic: string | null; active: boolean };
type Word = { word: string; hint: string | null; active: boolean; used_on: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = createServiceClient();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  const [{ data: questions }, { data: words }, { data: recent }] = await Promise.all([
    db.from("mc_quiz_questions").select("id, prompt, options, correct, topic, active").order("created_at", { ascending: false }).limit(300),
    db.from("mc_word_bank").select("word, hint, active, used_on").order("used_on", { ascending: false, nullsFirst: false }).order("word").limit(500),
    db.from("mc_points").select("user_id, amount, source, note, created_at").order("created_at", { ascending: false }).limit(25),
  ]);
  const qs = (questions as Question[] | null) ?? [];
  const ws = (words as Word[] | null) ?? [];
  const todayWord = ws.find((w) => w.used_on === today);
  const fresh = ws.filter((w) => w.active && !w.used_on).length;

  const ids = [...new Set((recent ?? []).map((r) => r.user_id as string))];
  const { data: names } = ids.length ? await db.from("mc_profiles").select("id, username").in("id", ids) : { data: [] };
  const nameOf = new Map((names ?? []).map((n) => [n.id as string, n.username as string]));

  return (
    <div className="space-y-16">
      <Flash msg={msg} />

      <section aria-labelledby="quiz" className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <h2 id="quiz" className="text-2xl font-bold">Nova pergunta da Arena</h2>
          <p className="mt-1 text-nevoa">
            {qs.filter((q) => q.active).length} ativas. As de exemplo (folclore) estão aí só para a arena funcionar no primeiro
            dia: troque por perguntas sobre as suas histórias.
          </p>
          <form action={createQuestion} className="mt-5 space-y-3">
            <Field label="Pergunta"><textarea name="prompt" className="field" rows={2} required minLength={5} maxLength={240} /></Field>
            <Field label="Assunto (opcional)"><input name="topic" className="field" maxLength={40} placeholder="Fome Herdada" /></Field>
            <fieldset className="space-y-2">
              <legend className="label">Respostas (marque a certa; 2 a 4)</legend>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <input type="radio" name="correct" value={i} defaultChecked={i === 0} aria-label={`Resposta ${i + 1} é a certa`} className="h-5 w-5 accent-[#f0b33c]" />
                  <input name={`o${i}`} className="field" maxLength={80} required={i < 2} placeholder={i < 2 ? `Resposta ${i + 1}` : `Resposta ${i + 1} (opcional)`} />
                </div>
              ))}
            </fieldset>
            <button className="btn btn-primary">Adicionar pergunta</button>
          </form>
        </div>
        <div>
          <h3 className="text-xl font-bold">Perguntas</h3>
          <ul className="mt-3 max-h-[36rem] divide-y divide-veu overflow-y-auto border-y border-veu">
            {qs.map((q) => (
              <li key={q.id} className={`py-3 ${q.active ? "" : "opacity-50"}`}>
                <p className="font-bold">{q.prompt}</p>
                <p className="text-sm text-nevoa">
                  {q.topic && `${q.topic} · `}
                  {q.options.map((o, i) => (i === q.correct ? `✔ ${o}` : o)).join(" · ")}
                </p>
                <div className="mt-2 flex gap-2">
                  <form action={toggleQuestion}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="active" value={String(!q.active)} />
                    <button className="btn btn-ghost py-1 text-sm">{q.active ? "Desativar" : "Ativar"}</button>
                  </form>
                  <form action={deleteQuestion}>
                    <input type="hidden" name="id" value={q.id} />
                    <button className="btn btn-ghost py-1 text-sm text-fome">Apagar</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="oraculo" className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <h2 id="oraculo" className="text-2xl font-bold">Palavra do Oráculo</h2>
          <p className="mt-1 text-nevoa">
            Hoje: <strong className="uppercase text-osso">{todayWord ? todayWord.word : "ainda não sorteada"}</strong> ·{" "}
            {fresh} palavras novas na fila (cada dia usa uma; quando acabar, as antigas voltam).
          </p>
          <form action={addWords} className="mt-5 space-y-3">
            <Field label="Uma por linha, no formato palavra;dica (5 letras, acento é ignorado)">
              <textarea name="words" className="field font-mono" rows={6} placeholder={"teias;Armadilha de aranha\nlenda;Toda vila tem uma"} />
            </Field>
            <button className="btn btn-primary">Adicionar palavras</button>
          </form>
        </div>
        <div>
          <h3 className="text-xl font-bold">Banco de palavras</h3>
          <ul className="mt-3 flex max-h-[28rem] flex-wrap gap-2 overflow-y-auto">
            {ws.map((w) => (
              <li key={w.word}>
                <form action={toggleWord} className={`flex items-center gap-1 rounded-full py-1 pl-3 pr-1 text-sm ${w.active ? "bg-veu" : "bg-veu/40 text-nevoa line-through"}`} title={w.hint ?? ""}>
                  <span className="uppercase">{w.word}</span>
                  {w.used_on && <span className="text-xs text-nevoa">{w.used_on.split("-").reverse().slice(0, 2).join("/")}</span>}
                  <input type="hidden" name="word" value={w.word} />
                  <input type="hidden" name="active" value={String(!w.active)} />
                  <button aria-label={w.active ? `Desativar ${w.word}` : `Ativar ${w.word}`} className="rounded-full px-2 text-nevoa hover:bg-noite hover:text-osso">
                    {w.active ? "×" : "+"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="pontos" className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <h2 id="pontos" className="text-2xl font-bold">Ajustar pontos de influência</h2>
          <p className="mt-1 text-nevoa">Para premiar (live, evento, fan art) ou tirar pontos de quem farmou com contas falsas. Fica registrado.</p>
          <form action={adjustPoints} className="mt-5 space-y-3">
            <Field label="@ do membro"><input name="username" className="field" required maxLength={25} placeholder="@usuario" /></Field>
            <Field label="Pontos (negativo para tirar)"><input name="amount" type="number" className="field" required min={-5000} max={5000} /></Field>
            <Field label="Motivo"><input name="note" className="field" required minLength={3} maxLength={120} placeholder="Venceu o desafio da live" /></Field>
            <button className="btn btn-primary">Aplicar</button>
          </form>
        </div>
        <div>
          <h3 className="text-xl font-bold">Últimos pontos entregues</h3>
          <ul className="mt-3 divide-y divide-veu border-y border-veu text-[0.95rem]">
            {(recent ?? []).map((r, i) => (
              <li key={i} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 truncate">
                  @{nameOf.get(r.user_id as string) ?? "?"} · {r.source}{r.note ? ` · ${r.note}` : ""}
                  <span className="block text-xs text-nevoa">{dateTime(r.created_at as string)}</span>
                </span>
                <span className={`font-bold tabular-nums ${(r.amount as number) > 0 ? "text-musgo" : "text-fome"}`}>{r.amount as number}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
