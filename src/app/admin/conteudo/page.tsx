import { createServiceClient } from "@/lib/supabase/server";
import { dateTime, POST_KIND_LABEL, TIER_NAMES } from "@/lib/format";
import { createPost, createVideo, deletePost, deleteVideo, upsertChannelStat } from "../actions";
import { Field, Flash } from "../flash";

function TierSelect({ name }: { name: string }) {
  return (
    <select name={name} className="field" defaultValue="0">
      {Object.entries(TIER_NAMES).map(([tier, label]) => (
        <option key={tier} value={tier}>{tier === "0" ? "Todos" : `${label} ou acima`}</option>
      ))}
    </select>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = createServiceClient();
  const [{ data: posts }, { data: videos }] = await Promise.all([
    db.from("mc_posts").select("id, title, kind, min_tier, published_at").order("published_at", { ascending: false }).limit(30),
    db.from("mc_videos").select("id, title, episode_label, public_at, min_tier").order("public_at", { ascending: false }).limit(30),
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  return (
    <div className="space-y-16">
      <Flash msg={msg} />

      <section className="grid gap-10 lg:grid-cols-2">
        <form action={createPost} className="space-y-4">
          <h2 className="text-2xl font-bold">Nova novidade</h2>
          <Field label="Título"><input name="title" className="field" required maxLength={120} /></Field>
          <Field label="Texto"><textarea name="body" className="field" rows={7} required maxLength={8000} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo">
              <select name="kind" className="field">
                {Object.entries(POST_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Quem vê"><TierSelect name="min_tier" /></Field>
            <Field label="Publicar em (vazio = agora)"><input name="published_at" type="datetime-local" className="field" /></Field>
            <label className="flex items-center gap-2 pt-7"><input type="checkbox" name="pinned" className="size-4 accent-ambar" /> Fixar no topo</label>
          </div>
          <button className="btn btn-primary" type="submit">Publicar novidade</button>
        </form>

        <div>
          <h2 className="text-2xl font-bold">Publicadas</h2>
          <ul className="mt-4 divide-y divide-veu">
            {(posts ?? []).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <span>
                  {p.title}
                  <span className="block text-sm text-nevoa">
                    {POST_KIND_LABEL[p.kind]} · {p.min_tier ? `${TIER_NAMES[p.min_tier]}+` : "todos"} · {dateTime(p.published_at)}
                  </span>
                </span>
                <form action={deletePost}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn btn-ghost py-1 text-sm" type="submit">Apagar</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="grid gap-10 lg:grid-cols-2">
        <form action={createVideo} className="space-y-4">
          <h2 className="text-2xl font-bold">Novo vídeo antecipado</h2>
          <Field label="Título"><input name="title" className="field" required maxLength={120} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Série"><input name="series" className="field" maxLength={60} placeholder="Fome Herdada" /></Field>
            <Field label="Episódio"><input name="episode_label" className="field" maxLength={40} placeholder="Parte 20" /></Field>
          </div>
          <Field label="Link (YouTube não listado, Vimeo ou Google Drive)"><input name="embed_url" type="url" className="field" required /></Field>
          <Field label="Descrição"><textarea name="description" className="field" rows={3} maxLength={1000} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fica público em (horário de Brasília)"><input name="public_at" type="datetime-local" className="field" required /></Field>
            <Field label="Exclusivo para"><TierSelect name="min_tier" /></Field>
          </div>
          <p className="text-sm text-nevoa">Apoiadores veem antes conforme o plano: Aventureiro 24 h, Guardião 48 h, Lenda 72 h antes desse horário.</p>
          <button className="btn btn-primary" type="submit">Salvar vídeo</button>
        </form>

        <div>
          <h2 className="text-2xl font-bold">Vídeos</h2>
          <ul className="mt-4 divide-y divide-veu">
            {(videos ?? []).map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-3">
                <span>
                  {v.episode_label ? `${v.episode_label} · ` : ""}{v.title}
                  <span className="block text-sm text-nevoa">público em {dateTime(v.public_at)}{v.min_tier ? ` · ${TIER_NAMES[v.min_tier]}+` : ""}</span>
                </span>
                <form action={deleteVideo}>
                  <input type="hidden" name="id" value={v.id} />
                  <button className="btn btn-ghost py-1 text-sm" type="submit">Apagar</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <form action={upsertChannelStat} className="max-w-3xl space-y-4">
          <h2 className="text-2xl font-bold">Números do canal</h2>
          <p className="text-nevoa">Registre os seguidores de tempos em tempos. O gráfico de crescimento da página inicial usa esses números.</p>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Dia"><input name="recorded_on" type="date" className="field" defaultValue={today} required /></Field>
            <Field label="Instagram"><input name="instagram_followers" inputMode="numeric" className="field" /></Field>
            <Field label="TikTok"><input name="tiktok_followers" inputMode="numeric" className="field" /></Field>
            <Field label="YouTube"><input name="youtube_subscribers" inputMode="numeric" className="field" /></Field>
          </div>
          <Field label="Observação (opcional)"><input name="note" className="field" maxLength={200} placeholder="ex.: Parte 19 viralizou" /></Field>
          <button className="btn btn-primary" type="submit">Salvar números</button>
        </form>
      </section>
    </div>
  );
}
