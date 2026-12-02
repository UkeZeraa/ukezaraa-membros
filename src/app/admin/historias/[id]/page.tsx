import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { publicSupabaseConfig } from "@/lib/config";
import { addPanelByUrl, deleteChapter, deletePanel, movePanel, updateChapter, updatePanel } from "../../story-actions";
import { Field, Flash } from "../../flash";
import { Uploader } from "./uploader";

const EFFECTS = [
  ["surgir", "Surgir (sobe suave)"],
  ["zoom", "Zoom lento (câmera)"],
  ["tremor", "Tremor (impacto)"],
  ["flash", "Flash branco"],
  ["deslizar", "Deslizar da direita"],
  ["nenhum", "Sem efeito"],
] as const;

function toLocalInput(iso: string) {
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const [{ id }, { msg }] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createServiceClient();
  const { data: chapter } = await db.from("mc_chapters").select("id, story_id, number, title, public_at, min_tier").eq("id", id).maybeSingle();
  if (!chapter) notFound();
  const [{ data: story }, { data: panels }] = await Promise.all([
    db.from("mc_stories").select("id, title").eq("id", chapter.story_id).maybeSingle(),
    db.from("mc_panels").select("id, sort, kind, url, caption, effect").eq("chapter_id", id).order("sort").order("created_at"),
  ]);

  return (
    <div className="space-y-12">
      <Flash msg={msg} />
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <Link href="/admin/historias" className="font-mono text-xs uppercase text-nevoa">← histórias</Link>
          <h1 className="mt-2 text-4xl">{story?.title} · cap. {chapter.number}</h1>
        </div>
        <Link href={`/ler/${chapter.story_id}/${chapter.number}`} className="btn btn-ghost">Ver como leitor</Link>
      </div>

      <section className="grid gap-10 lg:grid-cols-2">
        <div className="frame p-5">
          <h2 className="text-2xl font-extrabold uppercase">Subir vídeos e fotos</h2>
          <p className="mt-1 text-sm text-nevoa">
            Escolha vários de uma vez (na ordem em que devem aparecer). Vídeos tocam sozinhos, sem som, quando o quadro aparece na
            tela. Até 50 MB por arquivo: MP4, WEBM, JPG, PNG, WEBP ou GIF.
          </p>
          <Uploader sb={publicSupabaseConfig()} chapterId={chapter.id} effects={EFFECTS.map(([v, l]) => ({ value: v, label: l }))} />
        </div>
        <div className="frame p-5">
          <h2 className="text-2xl font-extrabold uppercase">Ou por link</h2>
          <form action={addPanelByUrl} className="mt-4 space-y-3">
            <input type="hidden" name="chapter_id" value={chapter.id} />
            <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
              <Field label="Tipo">
                <select name="kind" className="field" defaultValue="instagram">
                  <option value="instagram">Post/Reels do Instagram</option>
                  <option value="youtube">YouTube</option>
                  <option value="imagem">Imagem (link)</option>
                  <option value="video">Vídeo MP4 (link)</option>
                </select>
              </Field>
              <Field label="Link"><input name="url" className="field" required maxLength={600} placeholder="https://www.instagram.com/reel/…" /></Field>
            </div>
            <Field label="Texto do quadro (balão de narração, opcional)"><input name="caption" className="field" maxLength={400} /></Field>
            <Field label="Efeito ao aparecer">
              <select name="effect" className="field" defaultValue="surgir">
                {EFFECTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <button className="btn btn-primary">Adicionar quadro</button>
          </form>
        </div>
      </section>

      <section>
        <h2 className="text-3xl font-extrabold uppercase">Quadros ({panels?.length ?? 0})</h2>
        <ol className="mt-5 space-y-4">
          {(panels ?? []).map((p, i) => (
            <li key={p.id} className="grid gap-4 border border-veu p-4 md:grid-cols-[10rem_1fr]">
              <div className="aspect-[3/4] overflow-hidden bg-breu">
                {p.kind === "imagem" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : p.kind === "video" ? (
                  <video src={p.url} className="h-full w-full object-cover" muted preload="metadata" />
                ) : (
                  <span className="grid h-full place-items-center font-mono text-xs uppercase text-nevoa">{p.kind}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="font-mono text-xs uppercase text-nevoa">#{i + 1} · {p.kind}</p>
                <p className="truncate text-sm text-nevoa">{p.url}</p>
                <form action={updatePanel} className="mt-3 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="chapter_id" value={chapter.id} />
                  <Field label="Texto do quadro"><input name="caption" className="field" maxLength={400} defaultValue={p.caption ?? ""} /></Field>
                  <Field label="Efeito">
                    <select name="effect" className="field" defaultValue={p.effect}>
                      {EFFECTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </Field>
                  <button className="btn btn-ghost">Salvar</button>
                </form>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["up", "down"] as const).map((dir) => (
                    <form key={dir} action={movePanel}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="chapter_id" value={chapter.id} />
                      <input type="hidden" name="dir" value={dir} />
                      <button className="btn btn-ghost px-3 py-1 text-xs" disabled={(dir === "up" && i === 0) || (dir === "down" && i === (panels?.length ?? 0) - 1)}>
                        {dir === "up" ? "↑ Subir" : "↓ Descer"}
                      </button>
                    </form>
                  ))}
                  <form action={deletePanel}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="chapter_id" value={chapter.id} />
                    <button className="btn btn-ghost px-3 py-1 text-xs text-fome">Apagar</button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-veu pt-8">
        <h2 className="text-2xl font-extrabold uppercase">Dados do capítulo</h2>
        <form action={updateChapter} className="mt-4 grid gap-3 md:grid-cols-[7rem_1fr_14rem_14rem] md:items-end">
          <input type="hidden" name="id" value={chapter.id} />
          <Field label="Número"><input name="number" type="number" className="field" defaultValue={chapter.number} min={0} max={9999} /></Field>
          <Field label="Título"><input name="title" className="field" maxLength={120} defaultValue={chapter.title ?? ""} /></Field>
          <Field label="Público em"><input name="public_at" type="datetime-local" className="field" defaultValue={toLocalInput(chapter.public_at)} /></Field>
          <Field label="Quem pode ler">
            <select name="min_tier" className="field" defaultValue={String(chapter.min_tier)}>
              <option value="0">Todos (apoiadores antes)</option>
              <option value="1">Só Aventureiro+</option>
              <option value="2">Só Guardião+</option>
              <option value="3">Só Lenda</option>
            </select>
          </Field>
          <button className="btn btn-primary md:col-span-4 md:justify-self-start">Salvar capítulo</button>
        </form>
        <form action={deleteChapter} className="mt-8">
          <input type="hidden" name="id" value={chapter.id} />
          <button className="btn btn-ghost text-fome">Apagar capítulo e arquivos</button>
        </form>
      </section>
    </div>
  );
}
