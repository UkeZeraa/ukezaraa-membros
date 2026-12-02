import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { dateTime, TIER_NAMES } from "@/lib/format";
import { createChapter, deleteStory, saveStory } from "../story-actions";
import { Field, Flash } from "../flash";

type Story = { id: string; title: string; synopsis: string | null; cover_url: string | null; status: string; sort: number };
type Chapter = { id: string; story_id: string; number: number; title: string | null; public_at: string; min_tier: number };

const STATUS = [
  ["em_andamento", "Em andamento"],
  ["pausada", "Pausada"],
  ["concluida", "Concluída"],
  ["rascunho", "Rascunho (escondida)"],
] as const;

function StoryFields({ s }: { s?: Story }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Título"><input name="title" className="field" required maxLength={80} defaultValue={s?.title} /></Field>
        <Field label="Endereço (fica no link)">
          <input name="id" className="field" required maxLength={60} defaultValue={s?.id} readOnly={Boolean(s)} placeholder="fome-herdada" />
        </Field>
      </div>
      <Field label="Sinopse"><textarea name="synopsis" className="field" rows={3} maxLength={600} defaultValue={s?.synopsis ?? ""} /></Field>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_6rem]">
        <Field label="Capa (link https, opcional)"><input name="cover_url" className="field" maxLength={600} defaultValue={s?.cover_url ?? ""} /></Field>
        <Field label="Situação">
          <select name="status" className="field" defaultValue={s?.status ?? "em_andamento"}>
            {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="Ordem"><input name="sort" type="number" className="field" defaultValue={s?.sort ?? 0} min={0} max={999} /></Field>
      </div>
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = createServiceClient();
  const [{ data: stories }, { data: chapters }, { data: counts }] = await Promise.all([
    db.from("mc_stories").select("id, title, synopsis, cover_url, status, sort").order("sort").order("created_at", { ascending: false }),
    db.from("mc_chapters").select("id, story_id, number, title, public_at, min_tier").order("number"),
    db.from("mc_panels").select("chapter_id"),
  ]);
  const ss = (stories as Story[] | null) ?? [];
  const cs = (chapters as Chapter[] | null) ?? [];
  const panelCount = new Map<string, number>();
  for (const p of counts ?? []) panelCount.set(p.chapter_id as string, (panelCount.get(p.chapter_id as string) ?? 0) + 1);
  const now = new Date();

  return (
    <div className="space-y-16">
      <Flash msg={msg} />

      <section aria-labelledby="nova" className="grid gap-10 lg:grid-cols-2">
        <div>
          <h2 id="nova" className="text-3xl font-extrabold uppercase">Nova história</h2>
          <form action={saveStory} className="mt-5 space-y-3">
            <StoryFields />
            <button className="btn btn-primary">Criar história</button>
          </form>
        </div>
        <div>
          <h2 className="text-3xl font-extrabold uppercase">Novo capítulo</h2>
          {ss.length === 0 ? (
            <p className="mt-4 text-nevoa">Crie uma história primeiro.</p>
          ) : (
            <form action={createChapter} className="mt-5 space-y-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                <Field label="História">
                  <select name="story_id" className="field">
                    {ss.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                  </select>
                </Field>
                <Field label="Número"><input name="number" type="number" className="field" required min={0} max={9999} /></Field>
              </div>
              <Field label="Título do capítulo (opcional)"><input name="title" className="field" maxLength={120} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Fica público em (vazio = agora)"><input name="public_at" type="datetime-local" className="field" /></Field>
                <Field label="Quem pode ler">
                  <select name="min_tier" className="field" defaultValue="0">
                    <option value="0">Todos (apoiadores leem antes)</option>
                    <option value="1">Só Aventureiro+</option>
                    <option value="2">Só Guardião+</option>
                    <option value="3">Só Lenda</option>
                  </select>
                </Field>
              </div>
              <p className="text-sm text-nevoa">
                Dica: coloque a data em que o episódio sai no Instagram. Apoiadores leem 24 a 72 horas antes, conforme o plano.
              </p>
              <button className="btn btn-primary">Criar e adicionar quadros</button>
            </form>
          )}
        </div>
      </section>

      {ss.map((s) => {
        const list = cs.filter((c) => c.story_id === s.id);
        return (
          <section key={s.id} className="border-t border-veu pt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-3xl font-extrabold uppercase">{s.title}</h2>
              <Link href={`/historias/${s.id}`} className="font-mono text-xs uppercase text-nevoa">ver no site →</Link>
            </div>
            <ul className="mt-4 divide-y divide-veu border-y border-veu">
              {list.map((c) => {
                const future = new Date(c.public_at) > now;
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-4 py-3">
                    <span className="w-12 font-display text-2xl font-extrabold italic text-nevoa">{c.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{c.title ?? `Capítulo ${c.number}`}</span>
                      <span className="font-mono text-xs text-nevoa">
                        {future ? "público em " : "publicado "}{dateTime(c.public_at)} · {panelCount.get(c.id) ?? 0} quadros
                        {c.min_tier > 0 ? ` · só ${TIER_NAMES[c.min_tier]}+` : ""}
                      </span>
                    </span>
                    <Link href={`/admin/historias/${c.id}`} className="btn btn-ghost px-3 py-1.5 text-xs">Quadros</Link>
                  </li>
                );
              })}
              {list.length === 0 && <li className="py-3 text-nevoa">Sem capítulos ainda.</li>}
            </ul>
            <details className="mt-4">
              <summary className="cursor-pointer font-mono text-xs uppercase text-nevoa">Editar história</summary>
              <form action={saveStory} className="mt-4 space-y-3">
                <StoryFields s={s} />
                <button className="btn btn-primary">Salvar</button>
              </form>
              <form action={deleteStory} className="mt-6 flex flex-wrap items-end gap-3 border-t border-veu pt-4">
                <input type="hidden" name="id" value={s.id} />
                <Field label={`Para apagar tudo, digite "${s.id}"`}><input name="confirm" className="field" /></Field>
                <button className="btn btn-ghost text-fome">Apagar história</button>
              </form>
            </details>
          </section>
        );
      })}
    </div>
  );
}
